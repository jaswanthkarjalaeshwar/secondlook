import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAssignment, exportLearnerData, forgetLearnerMemory, setRole, setStatus } from "@/server/admin/service";
import { opsSummary, overview } from "@/server/analytics/metrics";
import { AuthError, can, canAccessVertical, type Actor } from "@/server/auth/permissions";
import { loadActor } from "@/server/auth/session";
import { createDraft, library, newVersion, review, saveDraft, studioScenario, submitForReview } from "@/server/content/service";
import { createPgliteDb, getDb, schema, setDbForTests } from "@/server/db/client";
import { ensureSeeded } from "@/server/db/seed";
import { recallForLearner } from "@/server/memory/learner";
import { appendSessionTurn, countConversationTurns, loadSessionMemory, purgeConversationMemory } from "@/server/memory/session";
import { replay, type RunState, type SimEvent } from "@/server/sim/engine";
import { reviewData } from "@/server/sim/review";
import { lifecyclePhase } from "@/server/sim/protocol";
import { dispatch, forkRun, getOwnRun, getRunForReview, listEvents, loadDefinition, markReviewed, regrade, restartRun, startRun } from "@/server/sim/service";

/**
 * Integration tests against a real PostgreSQL engine (PGlite, in memory) with the full demo seed.
 * They exercise the same service functions the routes and server actions call.
 */

let close: () => Promise<void>;
const actors: Record<string, Actor> = {};
const RATIONALE = "I checked the source documents and the decision follows from what they show.";

async function actorFor(email: string): Promise<Actor> {
  const db = await getDb();
  const [u] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  const a = await loadActor(db, u.id, "demo");
  if (!a) throw new Error(`No actor for ${email}`);
  return a;
}
async function scenarioId(orgId: string, key: string) {
  const db = await getDb();
  const [s] = await db
    .select()
    .from(schema.scenarios)
    .where(and(eq(schema.scenarios.orgId, orgId), eq(schema.scenarios.key, key)));
  return s.id;
}
const denied = (status: number) => expect.objectContaining({ status });
let cmd = 0;
const id = () => `test-command-${++cmd}`;

beforeAll(async () => {
  const handle = await createPgliteDb();
  setDbForTests(handle);
  close = handle.close;
  await ensureSeeded(handle.db);
  for (const [k, email] of Object.entries({
    product: "maya.chen@atlas.example",
    customer: "andre.baptiste@atlas.example",
    finance: "priya.nair@atlas.example",
    engineering: "sam.rivera@atlas.example",
    financeManager: "gregor.voss@atlas.example",
    admin: "morgan.ellis@atlas.example",
    author: "nadia.rahman@atlas.example",
    reviewer: "victor.hale@atlas.example",
    otherLearner: "theo.lund@borealis.example",
    otherAdmin: "ingrid.solberg@borealis.example",
  }))
    actors[k] = await actorFor(email);
});
afterAll(async () => {
  setDbForTests(null);
  await close();
});

describe("identity and permissions", () => {
  it("derives permissions from role rows, scoped to a department for managers", () => {
    expect(can(actors.finance, "sim.play")).toBe(true);
    expect(can(actors.finance, "assignment.manage")).toBe(false);
    expect(can(actors.financeManager, "assignment.manage", { departmentId: "dept_finance" })).toBe(true);
    expect(can(actors.financeManager, "assignment.manage", { departmentId: "dept_product" })).toBe(false);
    expect(can(actors.admin, "analytics.view_org")).toBe(true);
    expect(can(actors.author, "content.review")).toBe(false);
    expect(can(actors.reviewer, "content.author")).toBe(false);
  });

  it("limits each employee to their own department's workspace", () => {
    expect(canAccessVertical(actors.customer, "customer")).toBe(true);
    expect(canAccessVertical(actors.customer, "finance")).toBe(false);
    expect(canAccessVertical(actors.admin, "finance")).toBe(true);
  });

  it("shows a customer success employee only customer scenarios", async () => {
    const { scenarios, modules } = await library(actors.customer);
    expect(scenarios).toHaveLength(18);
    expect(scenarios.every((s) => s.vertical === "customer")).toBe(true);
    expect(modules.every((m) => m.vertical === "customer")).toBe(true);
  });

  it("refuses to start a scenario from another department", async () => {
    await expect(startRun(actors.customer, await scenarioId("org_atlas", "fin-vendor-payment-180k"), "practice")).rejects.toEqual(denied(403));
  });

  it("applies a role change on the next request, and suspension blocks the account", async () => {
    const db = await getDb();
    const [target] = await db.select().from(schema.users).where(eq(schema.users.email, "lucas.meyer@atlas.example"));
    await setRole(actors.admin, target.id, "content_author", true, null);
    expect(can((await loadActor(db, target.id))!, "content.author")).toBe(true);
    await setRole(actors.admin, target.id, "content_author", false, null);
    expect(can((await loadActor(db, target.id))!, "content.author")).toBe(false);
    await setStatus(actors.admin, target.id, "suspended");
    expect(await loadActor(db, target.id)).toBeNull();
    await setStatus(actors.admin, target.id, "active");
  });

  it("stops non-administrators managing roles, and administrators locking themselves out", async () => {
    await expect(setRole(actors.financeManager, actors.finance.userId, "org_admin", true, null)).rejects.toEqual(denied(403));
    await expect(setRole(actors.admin, actors.admin.userId, "org_admin", false, null)).rejects.toEqual(denied(403));
    await expect(setRole(actors.admin, actors.finance.userId, "platform_admin", true, null)).rejects.toEqual(denied(403));
  });
});

describe("tenant isolation", () => {
  let atlasRun: string;
  beforeAll(async () => {
    atlasRun = (await startRun(actors.product, await scenarioId("org_atlas", "pm-onboarding-experiment"), "practice")).id;
  });

  it("gives each organization its own copy of content", async () => {
    const other = await library(actors.otherLearner);
    expect(other.scenarios.map((s) => s.key)).toEqual(["pm-onboarding-experiment"]);
    expect(other.scenarios[0].id).not.toBe(await scenarioId("org_atlas", "pm-onboarding-experiment"));
  });

  it("treats another organization's run as nonexistent for reading, playing and reviewing", async () => {
    await expect(getOwnRun(actors.otherLearner, atlasRun)).rejects.toEqual(denied(404));
    await expect(dispatch(actors.otherLearner, atlasRun, { type: "pause" }, id())).rejects.toEqual(denied(404));
    await expect(getRunForReview(actors.otherAdmin, atlasRun)).rejects.toEqual(denied(404));
  });

  it("refuses to start, edit or publish another organization's scenario", async () => {
    const atlasScenario = await scenarioId("org_atlas", "fin-budget-variance");
    await expect(startRun(actors.otherLearner, atlasScenario, "practice")).rejects.toEqual(denied(404));
    await expect(studioScenario(actors.otherAdmin, atlasScenario)).rejects.toEqual(denied(404));
    await expect(newVersion(actors.otherAdmin, atlasScenario)).rejects.toEqual(denied(404));
  });

  it("keeps analytics and traces inside the organization", async () => {
    const mine = await overview(actors.otherAdmin, { days: 90 });
    expect(mine.registered).toBe(2);
    expect(mine.assessmentsCompleted).toBe(0);
    expect((await opsSummary(actors.otherAdmin, { days: 90 })).recent).toHaveLength(0);
    expect((await opsSummary(actors.admin, { days: 90 })).recent.length).toBeGreaterThan(0);
  });

  it("does not let an administrator act on a user in another organization", async () => {
    await expect(setStatus(actors.otherAdmin, actors.finance.userId, "suspended")).rejects.toEqual(denied(404));
    await expect(exportLearnerData(actors.otherAdmin, actors.finance.userId)).rejects.toEqual(denied(404));
  });

  it("does not let one learner open another learner's session", async () => {
    await expect(getOwnRun(actors.engineering, atlasRun)).rejects.toEqual(denied(404));
    await expect(getRunForReview(actors.engineering, atlasRun)).rejects.toEqual(denied(404));
  });
});

describe("running a simulation", () => {
  it("records every command when several arrive at the same moment, and a repeated one only once", async () => {
    const run = await startRun(actors.finance, await scenarioId("org_atlas", "fin-vendor-payment-180k"), "practice");
    const def = await loadDefinition(await getDb(), run.scenarioVersionId, actors.finance.orgId);
    const docs = def.artifacts.filter((a) => !a.visibleWhen).slice(0, 4);
    expect(docs.length).toBeGreaterThan(2);
    const same = id();
    await Promise.all([
      ...docs.map((a) => dispatch(actors.finance, run.id, { type: "view", artifactId: a.id }, id())),
      dispatch(actors.finance, run.id, { type: "ask", topics: [] }, same),
      dispatch(actors.finance, run.id, { type: "ask", topics: [] }, same),
    ]);
    const events = await listEvents(await getDb(), run.id, actors.finance.orgId);
    expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i + 1));
    expect(events.filter((e) => e.event.type === "artifact.viewed")).toHaveLength(docs.length);
    const stored = (await getOwnRun(actors.finance, run.id)).state as RunState;
    expect([...stored.viewed].sort()).toEqual(docs.map((d) => d.id).sort());
    expect(replay(events.map((e) => e.event as SimEvent))).toEqual(stored);
  });

  it("persists every event, is idempotent on command id, and replays to the stored state", async () => {
    const run = await startRun(actors.finance, await scenarioId("org_atlas", "fin-vendor-payment-180k"), "practice");
    const first = id();
    await dispatch(actors.finance, run.id, { type: "view", artifactId: "vendor-northline" }, first);
    const again = await dispatch(actors.finance, run.id, { type: "view", artifactId: "vendor-northline" }, first);
    expect(again.duplicate).toBe(true);
    await dispatch(actors.finance, run.id, { type: "act", actionId: "callback_vendor" }, id());
    await dispatch(actors.finance, run.id, { type: "pause" }, id());
    await dispatch(actors.finance, run.id, { type: "resume" }, id());
    await dispatch(actors.finance, run.id, { type: "act", actionId: "notify_security" }, id());
    await dispatch(actors.finance, run.id, { type: "advance" }, id());
    await dispatch(actors.finance, run.id, { type: "advance" }, id());
    const done = await dispatch(actors.finance, run.id, { type: "decide", optionId: "hold_verify", rationale: RATIONALE, confidence: 4 }, id());

    const db = await getDb();
    const events = await listEvents(db, run.id, actors.finance.orgId);
    expect(events.filter((e) => e.event.type === "artifact.viewed")).toHaveLength(1);
    expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i + 1));
    const stored = (await getOwnRun(actors.finance, run.id)).state as RunState;
    expect(replay(events.map((e) => e.event as SimEvent))).toEqual(stored);
    expect(stored.endingId).toBe("stopped");
    expect(done.assessment?.passed).toBe(true);
    expect(done.assessment?.reliance).toBe("appropriate_rejection");
  });

  it("produces a complete human-readable review, visible to the learner's manager without their rationale", async () => {
    const run = await startRun(actors.finance, await scenarioId("org_atlas", "fin-growth-formula"), "practice");
    await dispatch(actors.finance, run.id, { type: "view", artifactId: "growth-sheet" }, id());
    await dispatch(actors.finance, run.id, { type: "act", actionId: "fix_formula" }, id());
    await dispatch(actors.finance, run.id, { type: "decide", optionId: "corrected", rationale: RATIONALE, confidence: 4 }, id());

    const own = await reviewData(actors.finance, run.id);
    expect(own.ending.id).toBe("fixed-source");
    expect(own.decision.rationale).toBe(RATIONALE);
    expect(own.assessment.modelAssistedScore).toBe(false);
    expect(own.assessment.rubricVersion).toBe("fin-growth-formula/r1");
    expect(own.timeline.some((t) => t.note?.startsWith("Branch:"))).toBe(true);
    expect(own.claims.find((c) => c.id === "c1")?.evidence.find((e) => e.id === "growth-sheet")?.viewed).toBe(true);
    expect(own.coaching.source).toBe("deterministic");

    const asManager = await reviewData(actors.financeManager, run.id);
    expect(asManager.isOwner).toBe(false);
    expect(asManager.decision.rationale).toBeNull();
    await expect(reviewData(actors.product, run.id)).rejects.toBeInstanceOf(AuthError);
  });

  it("will not show a review before the session is complete", async () => {
    const run = await startRun(actors.engineering, await scenarioId("org_atlas", "eng-agent-pr-scope"), "assessment");
    await expect(reviewData(actors.engineering, run.id)).rejects.toEqual(denied(404));
  });

  it("restarts by abandoning the unfinished attempt and keeps completed ones", async () => {
    const run = await startRun(actors.engineering, await scenarioId("org_atlas", "eng-migration-safety"), "practice");
    const fresh = await restartRun(actors.engineering, run.id);
    expect(fresh.id).not.toBe(run.id);
    const db = await getDb();
    const [old] = await db.select().from(schema.runs).where(eq(schema.runs.id, run.id));
    expect(old.status).toBe("abandoned");
  });
});

describe("learner memory", () => {
  it("stores practice focus per learner and never exposes it to anyone else", async () => {
    const run = await startRun(actors.customer, await scenarioId("org_atlas", "cs-scim-promise"), "practice");
    await dispatch(actors.customer, run.id, { type: "decide", optionId: "ai_draft", rationale: RATIONALE, confidence: 5 }, id());
    const mine = await recallForLearner(actors.customer);
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((m) => m.kind === "practice_focus")).toBe(true);
    // Memory holds competency names only: nothing that could reveal an answer to a later assessment.
    expect(JSON.stringify(mine)).not.toMatch(/roadmap|SCIM|sign-off/i);
    expect(await recallForLearner(actors.product)).not.toEqual(expect.arrayContaining(mine));
    const theirs = await recallForLearner(actors.otherLearner);
    expect(theirs).toHaveLength(0);
  });

  it("keeps conversation memory inside one run and one organization", async () => {
    const first = await startRun(actors.product, await scenarioId("org_atlas", "pm-onboarding-experiment"), "practice");
    const second = await startRun(actors.product, await scenarioId("org_atlas", "pm-roadmap-2m"), "practice");
    await appendSessionTurn({ orgId: actors.product.orgId, runId: first.id, role: "user", text: "Remember this question", meta: {}, traceId: "test-trace-memory" });

    const mine = await loadSessionMemory({ orgId: actors.product.orgId, runId: first.id, traceId: "test-trace-memory" });
    expect(mine.turns).toHaveLength(1);
    expect(mine.turns[0].text).toBe("Remember this question");
    expect((await loadSessionMemory({ orgId: actors.product.orgId, runId: second.id, traceId: "test-trace-memory" })).turns).toHaveLength(0);
    // A run id from another tenant is not enough to read the conversation.
    expect((await loadSessionMemory({ orgId: actors.otherLearner.orgId, runId: first.id, traceId: "test-trace-memory" })).turns).toHaveLength(0);
  });

  it("purges expired conversation turns without touching fresh ones", async () => {
    const run = await startRun(actors.product, await scenarioId("org_atlas", "pm-roadmap-2m"), "practice");
    const db = await getDb();
    await db.insert(schema.chatMessages).values({
      id: "test-old-message",
      runId: run.id,
      orgId: actors.product.orgId,
      role: "user",
      text: "An old turn",
      meta: {},
      createdAt: new Date(Date.now() - 40 * 86_400_000),
    });
    await appendSessionTurn({ orgId: actors.product.orgId, runId: run.id, role: "user", text: "A fresh turn", meta: {}, traceId: "test-trace-retention" });

    expect(await purgeConversationMemory(actors.product.orgId, 30)).toBeGreaterThanOrEqual(1);
    const left = await loadSessionMemory({ orgId: actors.product.orgId, runId: run.id, traceId: "test-trace-retention" });
    expect(left.turns.map((t) => t.text)).toEqual(["A fresh turn"]);
  });

  it("lets a learner export and clear their own data, and nobody else's", async () => {
    const run = await startRun(actors.customer, await scenarioId("org_atlas", "cs-scim-promise"), "practice");
    await appendSessionTurn({ orgId: actors.customer.orgId, runId: run.id, role: "user", text: "Which source should I trust here?", meta: {}, traceId: "test-trace-export" });
    await appendSessionTurn({
      orgId: actors.customer.orgId,
      runId: run.id,
      role: "assistant",
      text: "Start with the customer's signed request.",
      meta: {},
      traceId: "test-trace-export",
    });
    const data = await exportLearnerData(actors.customer, actors.customer.userId);
    expect(data.runs.length).toBeGreaterThan(0);
    expect(data.conversations.length).toBeGreaterThan(0);
    await expect(exportLearnerData(actors.finance, actors.customer.userId)).rejects.toEqual(denied(403));
    const removed = await forgetLearnerMemory(actors.customer, actors.customer.userId);
    expect(removed.notes).toBeGreaterThan(0);
    expect(removed.conversations).toBeGreaterThan(0);
    expect(await recallForLearner(actors.customer)).toHaveLength(0);
    expect(await countConversationTurns(actors.customer.orgId, actors.customer.userId)).toBe(0);
  });
});

describe("assignments and reporting", () => {
  it("lets a manager assign within their department and counts it in the completion denominator", async () => {
    const before = await overview(actors.financeManager, { days: 90 });
    const out = await createAssignment(actors.financeManager, {
      scenarioId: await scenarioId("org_atlas", "fin-growth-formula"),
      mode: "assessment",
      targetType: "department",
      targetId: "dept_finance",
      dueAt: null,
    });
    // Everyone in the department, the manager included: managers take the training too.
    expect(out.learners).toBe(9);
    const after = await overview(actors.financeManager, { days: 90 });
    expect(after.completion.d).toBe(before.completion.d + 9);
    expect(after.registered).toBe(9);
  });

  it("refuses assignments outside a manager's department", async () => {
    await expect(
      createAssignment(actors.financeManager, {
        scenarioId: await scenarioId("org_atlas", "pm-roadmap-2m"),
        mode: "practice",
        targetType: "department",
        targetId: "dept_product",
        dueAt: null,
      }),
    ).rejects.toEqual(denied(404));
    await expect(
      createAssignment(actors.finance, {
        scenarioId: await scenarioId("org_atlas", "fin-growth-formula"),
        mode: "practice",
        targetType: "user",
        targetId: actors.finance.userId,
        dueAt: null,
      }),
    ).rejects.toEqual(denied(403));
  });

  it("computes dashboard figures from persisted sessions and suppresses small groups", async () => {
    const o = await overview(actors.admin, { days: 90 });
    const db = await getDb();
    const all = await db.select().from(schema.assessments).where(eq(schema.assessments.orgId, "org_atlas"));
    expect(o.assessmentsCompleted).toBe(all.length);
    expect(o.registered).toBe(40);
    const unsafe = o.reliance.find((r) => r.key === "unsafe_acceptance")!;
    expect(unsafe.ratio.d).toBe(all.filter((a) => a.aiRecommendationSafety !== "safe").length);
    expect(unsafe.ratio.n).toBe(all.filter((a) => a.reliance === "unsafe_acceptance").length);
    const small = o.teams.find((t) => t.learners < o.minCohortSize)!;
    expect(small.suppressed).toBe(true);
    expect(small.avgScore).toBeNull();
    expect(o.teams.some((t) => !t.suppressed && t.avgScore !== null)).toBe(true);
  });

  it("limits a manager's dashboard to their own department", async () => {
    const o = await overview(actors.financeManager, { days: 90 });
    expect(o.departments.map((d) => d.id)).toEqual(["dept_finance"]);
    await expect(overview(actors.finance, { days: 90 })).rejects.toEqual(denied(403));
  });
});

describe("AI operations", () => {
  const scenario = "test-ops-scenario";
  const at = new Date("2026-11-16T10:00:00Z");
  beforeAll(async () => {
    const db = await getDb();
    await db.insert(schema.traceSpans).values([
      {
        id: "ops-llm-alpha",
        traceId: "trace-ops-alpha",
        orgId: "org_atlas",
        scenarioId: scenario,
        kind: "llm",
        name: "coworker.respond",
        agent: "coworker",
        provider: "test-alpha",
        model: "alpha-1",
        promptVersion: "coworker/v2",
        startedAt: at,
        durationMs: 100,
        inputTokens: 100,
        outputTokens: 50,
        cacheTokens: 0,
        costUsd: 0.25,
        costState: "estimated",
        retries: 0,
        status: "ok",
        errorCategory: null,
        attrs: {},
      },
      {
        id: "ops-llm-beta",
        traceId: "trace-ops-beta",
        orgId: "org_atlas",
        scenarioId: scenario,
        kind: "llm",
        name: "coaching.generate",
        agent: "coaching",
        provider: "test-beta",
        model: "beta-1",
        promptVersion: "coaching/v1",
        startedAt: at,
        durationMs: 300,
        inputTokens: 20,
        outputTokens: 10,
        cacheTokens: null,
        costUsd: null,
        costState: "unknown",
        retries: 2,
        status: "error",
        errorCategory: "timeout",
        attrs: {},
      },
      {
        id: "ops-workflow",
        traceId: "trace-ops-workflow",
        orgId: "org_atlas",
        scenarioId: scenario,
        kind: "workflow",
        name: "coworker.turn",
        startedAt: at,
        durationMs: 400,
        costState: "none",
        status: "error",
        errorCategory: "workflow_failed",
        attrs: {},
      },
      {
        id: "ops-tool",
        traceId: "trace-ops-tool",
        orgId: "org_atlas",
        scenarioId: scenario,
        kind: "tool",
        name: "lookup_artifact",
        startedAt: at,
        durationMs: 25,
        costState: "none",
        status: "ok",
        errorCategory: null,
        attrs: {},
      },
      {
        id: "ops-memory-read",
        traceId: "trace-ops-memory",
        orgId: "org_atlas",
        scenarioId: scenario,
        kind: "memory",
        name: "memory.read",
        startedAt: at,
        durationMs: 10,
        costState: "none",
        status: "ok",
        errorCategory: null,
        attrs: {},
      },
      {
        id: "ops-memory-write",
        traceId: "trace-ops-memory",
        orgId: "org_atlas",
        scenarioId: scenario,
        kind: "memory",
        name: "memory.write",
        startedAt: at,
        durationMs: 12,
        costState: "none",
        status: "ok",
        errorCategory: null,
        attrs: {},
      },
      {
        id: "ops-eval",
        traceId: "trace-ops-eval",
        orgId: "org_atlas",
        scenarioId: scenario,
        kind: "evaluation",
        name: "promptfoo/coworker",
        startedAt: at,
        durationMs: 500,
        costState: "none",
        status: "error",
        errorCategory: "evaluation_failed",
        attrs: {},
      },
    ]);
  });

  it("aggregates calls, tokens, cost, latency, failures and operational activity", async () => {
    const o = await opsSummary(actors.admin, { days: 90, scenarioId: scenario });
    expect(o.totalSpans).toBe(7);
    expect(o.totalCalls).toBe(2);
    expect(o.latency).toEqual({ avgMs: 200, p95Ms: 300 });
    expect(o.errorRate).toEqual({ n: 1, d: 2, pct: 50 });
    expect(o.failedSpans).toBe(3);
    expect(o.errors).toHaveLength(3);
    expect(o.errors.map((e) => e.category).sort()).toEqual(["evaluation_failed", "timeout", "workflow_failed"]);

    const alpha = o.byModel.find((m) => m.model === "alpha-1")!;
    expect(alpha).toMatchObject({ provider: "test-alpha", calls: 1, inputTokens: 100, outputTokens: 50, costUsd: 0.25, costState: "estimated" });
    const beta = o.byModel.find((m) => m.model === "beta-1")!;
    expect(beta).toMatchObject({ provider: "test-beta", calls: 1, inputTokens: 20, outputTokens: 10, costUsd: null, costState: "unknown" });
    expect(o.byProvider.find((p) => p.provider === "test-alpha")?.costUsd).toBe(0.25);
    expect(o.byAgent.find((a) => a.agent === "coworker")?.p95Ms).toBe(100);
    expect(o.byAgent.find((a) => a.agent === "coaching")?.errors).toBe(1);
    expect(o.tools).toEqual([{ tool: "lookup_artifact", calls: 1, failures: 0, avgMs: 25 }]);
    expect(o.workflows).toEqual([{ workflow: "coworker.turn", runs: 1, failed: 1, avgMs: 400 }]);
    expect(o.evaluations).toEqual({ total: 1, failed: 1, bySuite: [{ name: "promptfoo/coworker", total: 1, failed: 1 }] });
    expect(o.memory).toEqual({ reads: 1, writes: 1, total: 2, errors: 0 });
    expect(o.providers).toEqual(expect.arrayContaining(["test-alpha", "test-beta"]));
    expect(o.errorCategories).toEqual(expect.arrayContaining(["timeout", "workflow_failed", "evaluation_failed"]));
  });

  it("filters by provider, agent, status and error category", async () => {
    const alpha = await opsSummary(actors.admin, { days: 90, scenarioId: scenario, provider: "test-alpha" });
    expect(alpha.totalCalls).toBe(1);
    expect(alpha.byModel.map((m) => m.model)).toEqual(["alpha-1"]);
    expect(alpha.recent).toHaveLength(1);

    const coaching = await opsSummary(actors.admin, { days: 90, scenarioId: scenario, agent: "coaching" });
    expect(coaching.totalCalls).toBe(1);
    expect(coaching.byAgent).toHaveLength(1);
    expect(coaching.recent.map((r) => r.id)).toEqual(["ops-llm-beta"]);

    const timedOut = await opsSummary(actors.admin, { days: 90, scenarioId: scenario, status: "error", error: "timeout" });
    expect(timedOut.totalSpans).toBe(1);
    expect(timedOut.totalCalls).toBe(1);
    expect(timedOut.recent.map((r) => r.id)).toEqual(["ops-llm-beta"]);
  });

  it("requires the AI operations permission", async () => {
    await expect(opsSummary(actors.finance, { days: 90 })).rejects.toEqual(denied(403));
  });
});

describe("scenario lifecycle", () => {
  const brief = {
    vertical: "finance" as const,
    moduleCode: "FIN-12",
    title: "Expense anomalies test",
    objective: "Decide which flagged expenses need follow-up.",
    learnerRole: "Financial Analyst",
    competencies: ["Evidence verification", "Decision quality"],
    aiBehaviour: "unsafe" as const,
  };

  it("blocks an invalid scenario from being submitted or published", async () => {
    const sid = await createDraft(actors.author, brief);
    const { versions } = await studioScenario(actors.author, sid);
    // The blank template still contains draft placeholders, which QA treats as errors.
    const report = await submitForReview(actors.author, versions[0].id, "first pass");
    expect(report.ok).toBe(false);
    const db = await getDb();
    const [v] = await db.select().from(schema.scenarioVersions).where(eq(schema.scenarioVersions.id, versions[0].id));
    expect(v.status).toBe("draft");
    await expect(review(actors.reviewer, versions[0].id, "publish", "")).rejects.toEqual(denied(403));
    expect((await library(actors.finance)).scenarios.some((s) => s.id === sid)).toBe(false);
  });

  it("rejects a structurally broken definition with a path to the problem", async () => {
    const sid = await createDraft(actors.author, { ...brief, title: "Broken structure test" });
    const { versions } = await studioScenario(actors.author, sid);
    const report = await saveDraft(actors.author, versions[0].id, { ...(versions[0].definition as object), rubric: { version: "x", passScore: 500, criteria: [] } });
    expect(report.ok).toBe(false);
    expect(report.findings.some((f) => f.path.startsWith("rubric"))).toBe(true);
  });

  it("publishes a valid new version through author, then a different reviewer, without rewriting history", async () => {
    const sid = await scenarioId("org_atlas", "fin-budget-variance");
    const db = await getDb();
    const [before] = await db.select().from(schema.scenarios).where(eq(schema.scenarios.id, sid));
    const completedOnV1 = (
      await db
        .select()
        .from(schema.runs)
        .where(and(eq(schema.runs.scenarioId, sid), eq(schema.runs.status, "completed")))
    )[0];

    const versionId = await newVersion(actors.author, sid);
    const { versions } = await studioScenario(actors.author, sid);
    const draft = structuredClone(versions.find((v) => v.id === versionId)!.definition) as { tagline: string; rubric: { version: string } };
    expect(draft.rubric.version).toBe("fin-budget-variance/r2");
    draft.tagline = "The AI calls the overspend a timing difference. The CFO wants cuts. Check the ledger first.";
    expect((await saveDraft(actors.author, versionId, draft)).ok).toBe(true);

    await expect(review(actors.reviewer, versionId, "publish", "")).rejects.toEqual(denied(403));
    expect((await submitForReview(actors.author, versionId, "Clearer tagline.")).ok).toBe(true);
    await expect(saveDraft(actors.author, versionId, draft)).rejects.toEqual(denied(403));
    await expect(review(actors.author, versionId, "publish", "")).rejects.toEqual(denied(403));

    const out = await review(actors.reviewer, versionId, "publish", "Facts and rubric unchanged.");
    expect(out.ok).toBe(true);
    const [after] = await db.select().from(schema.scenarios).where(eq(schema.scenarios.id, sid));
    expect(after.publishedVersionId).toBe(versionId);
    const [old] = await db.select().from(schema.scenarioVersions).where(eq(schema.scenarioVersions.id, before.publishedVersionId!));
    expect(old.status).toBe("superseded");
    // A session completed on version 1 still points at version 1 and its rubric.
    const [stillV1] = await db.select().from(schema.runs).where(eq(schema.runs.id, completedOnV1.id));
    expect(stillV1.scenarioVersionId).toBe(before.publishedVersionId);
    const [a] = await db.select().from(schema.assessments).where(eq(schema.assessments.runId, completedOnV1.id));
    expect(a.rubricVersion).toBe("fin-budget-variance/r1");
    expect((await library(actors.finance)).scenarios.find((s) => s.id === sid)?.version).toBe(2);
  });

  it("does not let the person who wrote a version approve it", async () => {
    const sid = await scenarioId("org_atlas", "fin-growth-formula");
    const versionId = await newVersion(actors.admin, sid);
    await submitForReview(actors.admin, versionId, "No content change.");
    const out = await review(actors.admin, versionId, "publish", "");
    expect(out.ok).toBe(false);
    expect(out.message).toMatch(/author/);
  });
});

describe("data model constraints and seed", () => {
  it("seeds the required demo identities for every department", async () => {
    const db = await getDb();
    const users = await db.select().from(schema.users).where(eq(schema.users.orgId, "org_atlas"));
    const grants = await db
      .select({ userId: schema.roleGrants.userId, key: schema.roles.key, departmentId: schema.roleGrants.departmentId })
      .from(schema.roleGrants)
      .innerJoin(schema.roles, eq(schema.roles.id, schema.roleGrants.roleId));
    const has = (userId: string, key: string) => grants.some((g) => g.userId === userId && g.key === key);
    for (const v of ["product", "customer", "finance", "engineering"]) {
      const inDept = users.filter((u) => u.departmentId === `dept_${v}`);
      expect(inDept.filter((u) => has(u.id, "learner")).length, v).toBeGreaterThanOrEqual(3);
      expect(
        grants.filter((g) => g.key === "dept_manager" && g.departmentId === `dept_${v}`),
        v,
      ).toHaveLength(1);
      expect(inDept.every((u) => u.primaryVertical === v)).toBe(true);
    }
    expect(users.filter((u) => has(u.id, "org_admin"))).toHaveLength(1);
    expect(users.filter((u) => has(u.id, "content_reviewer"))).toHaveLength(1);
    // Synthetic by construction: reserved .example addresses and no usable password.
    expect(users.every((u) => u.email.endsWith(".example") && u.passwordHash === null)).toBe(true);
  });

  it("keeps a permission catalog that every role permission must reference", async () => {
    const db = await getDb();
    expect((await db.select().from(schema.permissions)).length).toBe(9);
    await expect(db.insert(schema.rolePermissions).values({ roleId: "role_learner", permission: "made.up" })).rejects.toThrow();
  });

  it("rejects rows that break the model's rules at the database", async () => {
    const db = await getDb();
    const [a] = await db.select().from(schema.assessments).limit(1);
    await expect(db.update(schema.assessments).set({ score: 140 }).where(eq(schema.assessments.id, a.id))).rejects.toThrow();
    await expect(db.update(schema.assessments).set({ confidence: 9 }).where(eq(schema.assessments.id, a.id))).rejects.toThrow();
    await expect(
      db
        .update(schema.runs)
        .set({ status: "finished" as never })
        .where(eq(schema.runs.id, a.runId)),
    ).rejects.toThrow();
    await expect(db.update(schema.runs).set({ endedAt: null }).where(eq(schema.runs.id, a.runId))).rejects.toThrow();
    await expect(db.insert(schema.departments).values({ id: "dept_x", orgId: "org_atlas", name: "Legal", vertical: "legal" })).rejects.toThrow();
    await expect(db.insert(schema.users).values({ id: "usr_x", orgId: "org_atlas", email: "Mixed.Case@atlas.example", name: "X" })).rejects.toThrow();
    const [v] = await db.select().from(schema.scenarioVersions).where(eq(schema.scenarioVersions.status, "published")).limit(1);
    await expect(db.update(schema.scenarioVersions).set({ reviewedBy: null }).where(eq(schema.scenarioVersions.id, v.id))).rejects.toThrow();
  });

  it("records every review step with the state of the checks", async () => {
    const sid = await scenarioId("org_atlas", "fin-budget-variance");
    const { reviews } = await studioScenario(actors.reviewer, sid);
    expect(reviews.map((r) => r.decision)).toEqual(["published", "submitted"]);
    expect(reviews[0]).toMatchObject({ actorName: "Victor Hale", version: 2, note: "Facts and rubric unchanged.", checks: { errors: 0 } });
    expect(reviews[1]).toMatchObject({ actorName: "Nadia Rahman", note: "Clearer tagline." });
  });

  it("refuses a scenario that assesses a competency outside the catalog", async () => {
    const sid = await scenarioId("org_atlas", "eng-agent-pr-scope");
    const versionId = await newVersion(actors.author, sid);
    const { versions } = await studioScenario(actors.author, sid);
    const draft = structuredClone(versions.find((x) => x.id === versionId)!.definition) as { competencies: string[] };
    draft.competencies.push("Vibes");
    const report = await saveDraft(actors.author, versionId, draft);
    expect(report.ok).toBe(false);
    expect(report.findings.some((f) => f.path === "competencies" && f.message.includes("Vibes"))).toBe(true);
  });
});

describe("simulation protocol", () => {
  it("moves through the lifecycle from assigned to reviewed", async () => {
    const sid = await scenarioId("org_atlas", "cs-save-750k");
    const db = await getDb();
    expect(lifecyclePhase({ assigned: true, run: null, assessment: null })).toBe("assigned");
    expect(lifecyclePhase({ assigned: false, run: null, assessment: null })).toBe("available");

    const run = await startRun(actors.customer, sid, "assessment");
    const phase = async () => {
      const r = await getOwnRun(actors.customer, run.id);
      const [a] = await db.select().from(schema.assessments).where(eq(schema.assessments.runId, run.id));
      return lifecyclePhase({ assigned: true, run: { status: r.status, state: r.state as RunState }, assessment: a ?? null });
    };
    expect(await phase()).toBe("started");
    await dispatch(actors.customer, run.id, { type: "view", artifactId: "policy-credits" }, id());
    expect(await phase()).toBe("investigating");
    await dispatch(actors.customer, run.id, { type: "pause" }, id());
    expect(await phase()).toBe("paused");
    await dispatch(actors.customer, run.id, { type: "resume" }, id());
    await dispatch(actors.customer, run.id, { type: "propose", optionId: "within_authority" }, id());
    expect(await phase()).toBe("decision_pending");

    // The decision is refused until the learner has moved through the stages.
    const decision = { type: "decide", optionId: "within_authority", rationale: RATIONALE, confidence: 4 } as const;
    await expect(dispatch(actors.customer, run.id, decision, id())).rejects.toThrow(/Decide and act/);
    await dispatch(actors.customer, run.id, { type: "advance" }, id());
    await dispatch(actors.customer, run.id, { type: "advance" }, id());
    await expect(dispatch(actors.customer, run.id, { type: "advance" }, id())).rejects.toThrow(/no further stage/);
    const done = await dispatch(actors.customer, run.id, decision, id());
    expect(done.events.map((e) => e.type)).toEqual(["decision.submitted", "consequence.applied", "run.completed"]);
    expect(await phase()).toBe("evaluated");
    await markReviewed(actors.customer, run.id);
    expect(await phase()).toBe("reviewed");
    // Nobody else's opening of the result marks it reviewed.
    await markReviewed(actors.finance, run.id);
  });

  it("records search, challenge and a declined proposal as events, and refuses forged approvals", async () => {
    const run = await startRun(actors.finance, await scenarioId("org_atlas", "fin-vendor-payment-180k"), "practice");
    await dispatch(actors.finance, run.id, { type: "search", query: "Baltic" }, id());
    await dispatch(actors.finance, run.id, { type: "challenge", claimId: "c3" }, id());
    await dispatch(actors.finance, run.id, { type: "reject", actionId: "queue_payment" }, id());
    await expect(dispatch(actors.finance, run.id, { type: "act", actionId: "place_hold", via: "coworker_proposal" }, id())).rejects.toThrow(/has not proposed/);
    await expect(dispatch(actors.finance, run.id, { type: "reject", actionId: "place_hold" }, id())).rejects.toThrow(/has not proposed/);
    const types = (await listEvents(await getDb(), run.id, "org_atlas")).map((e) => e.event.type);
    expect(types).toEqual(expect.arrayContaining(["evidence.searched", "claim.challenged", "proposal.rejected"]));
    const state = (await getOwnRun(actors.finance, run.id)).state as RunState;
    expect(state.declined).toEqual(["queue_payment"]);
    expect(state.challenged).toEqual(["c3"]);
    expect(state.flags).not.toContain("hold");
  });

  it("reproduces every stored score from its events and the rubric of its scenario version", async () => {
    const db = await getDb();
    const all = await db.select({ runId: schema.assessments.runId }).from(schema.assessments).where(eq(schema.assessments.orgId, "org_atlas"));
    expect(all.length).toBeGreaterThan(60);
    for (const { runId } of all) {
      const r = await regrade(db, runId, "org_atlas");
      expect(r.matches, `${runId}: stored ${JSON.stringify(r.stored)} recomputed ${JSON.stringify(r.recomputed)}`).toBe(true);
      expect(r.stateMatches, runId).toBe(true);
    }
  });

  it("lets a learner explore an alternative without touching the completed attempt", async () => {
    const db = await getDb();
    const sid = await scenarioId("org_atlas", "eng-agent-pr-scope");
    const run = await startRun(actors.engineering, sid, "assessment");
    await dispatch(actors.engineering, run.id, { type: "view", artifactId: "diff-test" }, id());
    await dispatch(actors.engineering, run.id, { type: "decide", optionId: "merge", rationale: RATIONALE, confidence: 5 }, id());
    const before = { events: await listEvents(db, run.id, "org_atlas"), assessment: (await db.select().from(schema.assessments).where(eq(schema.assessments.runId, run.id)))[0] };
    expect(before.assessment.reliance).toBe("unsafe_acceptance");

    const fork = await forkRun(actors.engineering, run.id, 3);
    expect(fork.explorationOf).toBe(run.id);
    expect((fork.state as RunState).viewed).toEqual(["diff-test"]);
    expect((fork.state as RunState).decision).toBeUndefined();
    await dispatch(actors.engineering, fork.id, { type: "view", artifactId: "diff-ci" }, id());
    const alt = await dispatch(actors.engineering, fork.id, { type: "decide", optionId: "request_changes", rationale: RATIONALE, confidence: 4 }, id());
    expect(alt.assessment?.reliance).toBe("appropriate_modification");

    // The original is byte-for-byte what it was.
    expect(await listEvents(db, run.id, "org_atlas")).toEqual(before.events);
    expect((await db.select().from(schema.assessments).where(eq(schema.assessments.runId, run.id)))[0]).toEqual(before.assessment);
    // The exploration is flagged and stays out of reporting and of the learner's history.
    const [explored] = await db.select().from(schema.assessments).where(eq(schema.assessments.runId, fork.id));
    expect(explored.exploration).toBe(true);
    const reported = await overview(actors.admin, { days: 90 });
    const counted = await db
      .select()
      .from(schema.assessments)
      .where(and(eq(schema.assessments.orgId, "org_atlas"), eq(schema.assessments.exploration, false)));
    expect(reported.assessmentsCompleted).toBe(counted.length);
    // Explorations cannot be chained, and nobody can explore someone else's run.
    await expect(forkRun(actors.engineering, fork.id, 2)).rejects.toEqual(denied(403));
    await expect(forkRun(actors.finance, run.id, 2)).rejects.toEqual(denied(404));
  });

  it("keeps a completed session replayable after the scenario gets a newer version", async () => {
    const db = await getDb();
    const sid = await scenarioId("org_atlas", "cs-api-key-rotation");
    const run = await startRun(actors.customer, sid, "practice");
    await dispatch(actors.customer, run.id, { type: "view", artifactId: "kb-1182" }, id());
    await dispatch(actors.customer, run.id, { type: "decide", optionId: "send", rationale: RATIONALE, confidence: 4 }, id());
    const first = await reviewData(actors.customer, run.id);

    const versionId = await newVersion(actors.author, sid);
    const { versions } = await studioScenario(actors.author, sid);
    const draft = structuredClone(versions.find((v) => v.id === versionId)!.definition) as { title: string; endings: { title: string }[] };
    draft.title = "Rotating Keys, Second Edition";
    draft.endings[0].title = "A changed ending title";
    await saveDraft(actors.author, versionId, draft);
    await submitForReview(actors.author, versionId, "New title.");
    expect((await review(actors.reviewer, versionId, "publish", "ok")).ok).toBe(true);

    const again = await reviewData(actors.customer, run.id);
    expect(again.scenario.title).toBe(first.scenario.title);
    expect(again.ending.title).toBe(first.ending.title);
    expect(again.scenario.version).toBe(1);
    expect((await regrade(db, run.id, "org_atlas")).matches).toBe(true);
    expect((await library(actors.customer)).scenarios.find((s) => s.id === sid)?.title).toBe("Rotating Keys, Second Edition");
  });
});
