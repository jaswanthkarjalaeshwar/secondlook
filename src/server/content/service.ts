import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { draftScenario, qaScenario, type DraftBrief, type QaReport } from "../ai/agents";
import { assertCan, AuthError, can, canAccessVertical, type Actor } from "../auth/permissions";
import { getDb, schema } from "../db/client";
import { newId } from "../ids";
import { newTraceId } from "../obs/trace";
import { scenarioSchema, type Scenario, type Vertical } from "../sim/definition";
import { ATLAS } from "./atlas";

/** Scenario lifecycle: draft -> in_review -> published (or changes_requested) -> superseded / retired. */

async function audit(actor: Actor, action: string, target: string, meta: Record<string, unknown> = {}) {
  const db = await getDb();
  await db.insert(schema.auditEvents).values({ id: newId("aud"), orgId: actor.orgId, actorId: actor.userId, action, target, meta });
}
export { audit };

/**
 * The checks every lifecycle step runs: the deterministic QA report plus one rule that needs the
 * database, namely that a scenario only assesses competencies from the catalog. Reporting groups
 * by competency name, so a misspelt one would silently fall out of every dashboard.
 */
async function checks(actor: Actor, definition: unknown, scenarioId: string): Promise<QaReport> {
  const report = await qaScenario(definition, { traceId: newTraceId(), orgId: actor.orgId, scenarioId });
  const declared = (definition as { competencies?: unknown } | null)?.competencies;
  if (Array.isArray(declared)) {
    const db = await getDb();
    const known = new Set((await db.select({ name: schema.competencies.name }).from(schema.competencies)).map((c) => c.name));
    for (const c of declared)
      if (typeof c === "string" && !known.has(c)) report.findings.push({ severity: "error", path: "competencies", message: `"${c}" is not in the competency catalog.` });
    report.ok = !report.findings.some((f) => f.severity === "error");
  }
  return report;
}

async function recordReview(actor: Actor, scenarioVersionId: string, decision: "submitted" | "changes_requested" | "published", note: string, report: QaReport | null) {
  const db = await getDb();
  await db.insert(schema.contentReviews).values({
    id: newId("rev"),
    orgId: actor.orgId,
    scenarioVersionId,
    actorId: actor.userId,
    decision,
    note: note.trim().slice(0, 1000),
    checks: { errors: report?.findings.filter((f) => f.severity === "error").length ?? 0, warnings: report?.findings.filter((f) => f.severity === "warning").length ?? 0 },
  });
}

const canSeeContentOps = (actor: Actor) => can(actor, "content.author") || can(actor, "content.review");

/**
 * What a learner can open: published, not retired, in a vertical they have access to. The app shell
 * calls this on every page, so it reads the few fields a list shows and leaves the rest of each
 * definition in the database.
 */
export async function library(actor: Actor) {
  const db = await getDb();
  const v = schema.scenarioVersions;
  const field = (key: string) => sql<string>`${v.definition}->>${key}`;
  const [rows, modules] = await Promise.all([
    db
      .select({
        id: schema.scenarios.id,
        key: schema.scenarios.key,
        vertical: schema.scenarios.vertical,
        moduleCode: schema.scenarios.moduleCode,
        version: v.version,
        title: field("title"),
        tagline: field("tagline"),
        difficulty: field("difficulty"),
        estimatedMinutes: field("estimatedMinutes"),
        learnerRole: field("learnerRole"),
        competencies: sql`${v.definition}->'competencies'`.mapWith(v.definition),
      })
      .from(schema.scenarios)
      .innerJoin(v, eq(v.id, schema.scenarios.publishedVersionId))
      .where(and(eq(schema.scenarios.orgId, actor.orgId), isNull(schema.scenarios.retiredAt))),
    db.select().from(schema.modules),
  ]);
  const topic = new Map(modules.map((m) => [m.code, m.title]));
  const byCode = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
  return {
    scenarios: rows
      .filter((r) => canAccessVertical(actor, r.vertical as Vertical))
      .map((r) => ({
        ...r,
        /** What the module is about, in words. The code alone means nothing to a learner. */
        topic: topic.get(r.moduleCode) ?? r.moduleCode,
        vertical: r.vertical as Vertical,
        difficulty: r.difficulty as Scenario["difficulty"],
        estimatedMinutes: Number(r.estimatedMinutes),
        competencies: r.competencies as string[],
      }))
      .sort((a, b) => byCode(a.moduleCode, b.moduleCode)),
    modules: modules.filter((m) => canAccessVertical(actor, m.vertical as Vertical)).sort((a, b) => byCode(a.code, b.code)),
  };
}

export async function studioList(actor: Actor) {
  if (!canSeeContentOps(actor)) throw new AuthError(403, "You do not have access to the Scenario Studio.");
  const db = await getDb();
  const scenarios = await db.select().from(schema.scenarios).where(eq(schema.scenarios.orgId, actor.orgId));
  const versions = await db
    .select({
      id: schema.scenarioVersions.id,
      scenarioId: schema.scenarioVersions.scenarioId,
      version: schema.scenarioVersions.version,
      status: schema.scenarioVersions.status,
      createdAt: schema.scenarioVersions.createdAt,
      publishedAt: schema.scenarioVersions.publishedAt,
      changeNote: schema.scenarioVersions.changeNote,
    })
    .from(schema.scenarioVersions)
    .where(eq(schema.scenarioVersions.orgId, actor.orgId))
    .orderBy(desc(schema.scenarioVersions.version));
  return scenarios.map((s) => {
    const mine = versions.filter((v) => v.scenarioId === s.id);
    const working = mine.find((v) => v.status === "draft" || v.status === "in_review" || v.status === "changes_requested");
    return { ...s, latest: mine[0], working, versionCount: mine.length };
  });
}

export async function studioScenario(actor: Actor, scenarioId: string) {
  if (!canSeeContentOps(actor)) throw new AuthError(403, "You do not have access to the Scenario Studio.");
  const db = await getDb();
  const [scenario] = await db
    .select()
    .from(schema.scenarios)
    .where(and(eq(schema.scenarios.id, scenarioId), eq(schema.scenarios.orgId, actor.orgId)));
  if (!scenario) throw new AuthError(404, "Scenario not found.");
  const versions = await db
    .select({ v: schema.scenarioVersions, author: schema.users.name })
    .from(schema.scenarioVersions)
    .leftJoin(schema.users, eq(schema.users.id, schema.scenarioVersions.createdBy))
    .where(eq(schema.scenarioVersions.scenarioId, scenarioId))
    .orderBy(desc(schema.scenarioVersions.version));
  const reviews = await db
    .select({ r: schema.contentReviews, actor: schema.users.name, version: schema.scenarioVersions.version })
    .from(schema.contentReviews)
    .innerJoin(schema.scenarioVersions, eq(schema.scenarioVersions.id, schema.contentReviews.scenarioVersionId))
    .innerJoin(schema.users, eq(schema.users.id, schema.contentReviews.actorId))
    .where(and(eq(schema.scenarioVersions.scenarioId, scenarioId), eq(schema.contentReviews.orgId, actor.orgId)))
    .orderBy(desc(schema.contentReviews.at));
  return { scenario, versions: versions.map((r) => ({ ...r.v, authorName: r.author })), reviews: reviews.map((x) => ({ ...x.r, actorName: x.actor, version: x.version })) };
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);

export async function createDraft(actor: Actor, brief: DraftBrief): Promise<string> {
  assertCan(actor, "content.author");
  const db = await getDb();
  const [module] = await db.select().from(schema.modules).where(eq(schema.modules.code, brief.moduleCode));
  if (!module || module.vertical !== brief.vertical) throw new AuthError(404, "Choose a module that belongs to the selected vertical.");
  const key = `${slug(brief.title)}-${newId("k").slice(2, 7)}`;
  const { scenario: definition, source } = await draftScenario(brief, key, ATLAS.description, { traceId: newTraceId(), orgId: actor.orgId });
  const id = newId("scn");
  await db.insert(schema.scenarios).values({ id, orgId: actor.orgId, key, vertical: brief.vertical, moduleCode: brief.moduleCode, title: brief.title, createdBy: actor.userId });
  await db.insert(schema.scenarioVersions).values({
    id: newId("ver"),
    scenarioId: id,
    orgId: actor.orgId,
    version: 1,
    status: "draft",
    definition,
    changeNote: source === "model" ? "Narrative drafted by the authoring agent; facts and rubric are placeholders." : "Created from the blank template.",
    createdBy: actor.userId,
  });
  await audit(actor, "scenario.create", id, { source });
  return id;
}

async function editableVersion(actor: Actor, versionId: string) {
  const db = await getDb();
  const [v] = await db
    .select()
    .from(schema.scenarioVersions)
    .where(and(eq(schema.scenarioVersions.id, versionId), eq(schema.scenarioVersions.orgId, actor.orgId)));
  if (!v) throw new AuthError(404, "Version not found.");
  return v;
}

/** Saves a draft. Published versions are immutable: editing one means starting a new version. */
export async function saveDraft(actor: Actor, versionId: string, definition: unknown): Promise<QaReport> {
  assertCan(actor, "content.author");
  const v = await editableVersion(actor, versionId);
  if (v.status !== "draft" && v.status !== "changes_requested") throw new AuthError(403, "Only drafts can be edited. Start a new version to change published content.");
  if (typeof definition !== "object" || definition === null) throw new AuthError(403, "The definition must be a JSON object.");
  const db = await getDb();
  const title = (definition as { title?: unknown }).title;
  await db.update(schema.scenarioVersions).set({ definition, status: "draft" }).where(eq(schema.scenarioVersions.id, versionId));
  if (typeof title === "string" && title.trim())
    await db
      .update(schema.scenarios)
      .set({ title: title.trim().slice(0, 140) })
      .where(eq(schema.scenarios.id, v.scenarioId));
  await audit(actor, "scenario.save", v.scenarioId, { versionId });
  return checks(actor, definition, v.scenarioId);
}

export async function runQa(actor: Actor, versionId: string): Promise<QaReport> {
  if (!canSeeContentOps(actor)) throw new AuthError(403, "You do not have access to the Scenario Studio.");
  const v = await editableVersion(actor, versionId);
  return checks(actor, v.definition, v.scenarioId);
}

export async function newVersion(actor: Actor, scenarioId: string): Promise<string> {
  assertCan(actor, "content.author");
  const db = await getDb();
  const versions = await db
    .select()
    .from(schema.scenarioVersions)
    .where(and(eq(schema.scenarioVersions.scenarioId, scenarioId), eq(schema.scenarioVersions.orgId, actor.orgId)))
    .orderBy(desc(schema.scenarioVersions.version));
  if (!versions.length) throw new AuthError(404, "Scenario not found.");
  if (versions.some((v) => ["draft", "in_review", "changes_requested"].includes(v.status))) throw new AuthError(403, "This scenario already has a version in progress.");
  const base = versions[0];
  const def = structuredClone(base.definition) as Scenario;
  // A new version always gets a new rubric version, so completed attempts keep their meaning.
  def.rubric.version = `${def.key}/r${base.version + 1}`;
  const id = newId("ver");
  await db
    .insert(schema.scenarioVersions)
    .values({ id, scenarioId, orgId: actor.orgId, version: base.version + 1, status: "draft", definition: def, changeNote: "", createdBy: actor.userId });
  await audit(actor, "scenario.new_version", scenarioId, { version: base.version + 1 });
  return id;
}

export async function submitForReview(actor: Actor, versionId: string, changeNote: string): Promise<QaReport> {
  assertCan(actor, "content.author");
  const v = await editableVersion(actor, versionId);
  if (v.status !== "draft" && v.status !== "changes_requested") throw new AuthError(403, "Only a draft can be submitted.");
  const report = await checks(actor, v.definition, v.scenarioId);
  if (!report.ok) return report;
  const db = await getDb();
  await db
    .update(schema.scenarioVersions)
    .set({ status: "in_review", changeNote: changeNote.trim().slice(0, 500) || v.changeNote })
    .where(eq(schema.scenarioVersions.id, versionId));
  await recordReview(actor, versionId, "submitted", changeNote, report);
  await audit(actor, "scenario.submit", v.scenarioId, { versionId });
  return report;
}

/**
 * Publishing is the point where ground truth and scoring become authoritative, so it requires:
 * the review permission, a reviewer who is not the author, and a clean deterministic QA report.
 */
export async function review(
  actor: Actor,
  versionId: string,
  decision: "publish" | "request_changes",
  note: string,
): Promise<{ ok: boolean; report: QaReport | null; message: string }> {
  assertCan(actor, "content.review");
  const v = await editableVersion(actor, versionId);
  if (v.status !== "in_review") throw new AuthError(403, "This version is not waiting for review.");
  const db = await getDb();
  if (decision === "request_changes") {
    await db
      .update(schema.scenarioVersions)
      .set({ status: "changes_requested", reviewedBy: actor.userId, reviewNote: note.trim().slice(0, 1000) })
      .where(eq(schema.scenarioVersions.id, versionId));
    await recordReview(actor, versionId, "changes_requested", note, null);
    await audit(actor, "scenario.request_changes", v.scenarioId, { versionId });
    return { ok: true, report: null, message: "Returned to the author." };
  }
  if (v.createdBy === actor.userId) return { ok: false, report: null, message: "The author of a version cannot also approve it. Ask another reviewer." };
  const report = await checks(actor, v.definition, v.scenarioId);
  if (!report.ok) return { ok: false, report, message: "This version has validation errors and cannot be published." };
  const def = scenarioSchema.parse(v.definition);
  await db.transaction(async (tx) => {
    await tx
      .update(schema.scenarioVersions)
      .set({ status: "superseded" })
      .where(and(eq(schema.scenarioVersions.scenarioId, v.scenarioId), eq(schema.scenarioVersions.status, "published")));
    await tx
      .update(schema.scenarioVersions)
      .set({ status: "published", definition: def, reviewedBy: actor.userId, reviewNote: note.trim().slice(0, 1000), publishedAt: new Date() })
      .where(eq(schema.scenarioVersions.id, versionId));
    await tx
      .update(schema.scenarios)
      .set({ publishedVersionId: versionId, title: def.title, moduleCode: def.moduleCode, retiredAt: null })
      .where(eq(schema.scenarios.id, v.scenarioId));
  });
  await recordReview(actor, versionId, "published", note, report);
  await audit(actor, "scenario.publish", v.scenarioId, { versionId, version: v.version });
  return { ok: true, report, message: `Version ${v.version} is published.` };
}

export async function retire(actor: Actor, scenarioId: string) {
  assertCan(actor, "content.review");
  const db = await getDb();
  const rows = await db
    .update(schema.scenarios)
    .set({ retiredAt: new Date() })
    .where(and(eq(schema.scenarios.id, scenarioId), eq(schema.scenarios.orgId, actor.orgId)))
    .returning({ id: schema.scenarios.id });
  if (!rows.length) throw new AuthError(404, "Scenario not found.");
  await audit(actor, "scenario.retire", scenarioId);
}
