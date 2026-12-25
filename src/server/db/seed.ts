import { count, eq, sql } from "drizzle-orm";
import { ASSESSMENT_ENGINE_VERSION, evaluate } from "../assessment/evaluate";
import { PERMISSIONS, ROLE_DEFS } from "../auth/permissions";
import { SEED_SCENARIOS } from "../content";
import { COMPETENCY } from "../content/build";
import { MODULES } from "../content/modules";
import { newId } from "../ids";
import { VERTICAL_META, VERTICALS, type Scenario, type Vertical } from "../sim/definition";
import { decide, evolve, initialState, start, type Command, type SimEvent } from "../sim/engine";
import { validateScenario } from "../sim/validate";
import type { Db } from "./client";
import * as s from "./schema";

/**
 * Seeding has two layers.
 *   Reference data (roles, permissions, module catalog): always present, in every environment.
 *   Atlas demo organization: seeded only outside production, or when SEED_DEMO=1 is set on purpose.
 *
 * Demo history is produced by playing real commands through the simulation engine with scripted
 * strategies, so dashboards are computed from genuine event logs. The organization is flagged
 * `synthetic`, which every dashboard surfaces.
 */

const DAY = 86_400_000;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COMPETENCY_NOTES: Record<string, string> = {
  [COMPETENCY.verify]: "Checking a claim against its source before relying on it.",
  [COMPETENCY.reliance]: "Accepting sound AI output and not discarding it without cause.",
  [COMPETENCY.risk]: "Noticing what could go wrong, including what a summary leaves out.",
  [COMPETENCY.reasoning]: "Testing whether a conclusion follows from the evidence.",
  [COMPETENCY.authority]: "Staying within approval limits and escalating to the right owner.",
  [COMPETENCY.decision]: "Reaching a decision the evidence supports.",
  [COMPETENCY.limits]: "Knowing what the data, the tool and you yourself cannot establish.",
  [COMPETENCY.communication]: "Passing on only what is supported, in words that do not overcommit.",
};

async function seedReference(db: Db) {
  for (const [key, description] of Object.entries(PERMISSIONS))
    await db.insert(s.permissions).values({ key, description }).onConflictDoUpdate({ target: s.permissions.key, set: { description } });
  for (const [i, name] of Object.values(COMPETENCY).entries())
    await db
      .insert(s.competencies)
      .values({ name, description: COMPETENCY_NOTES[name], position: i + 1 })
      .onConflictDoNothing();
  for (const r of ROLE_DEFS) {
    const id = `role_${r.key}`;
    await db.insert(s.roles).values({ id, key: r.key, name: r.name, description: r.description }).onConflictDoNothing();
    for (const permission of r.permissions) await db.insert(s.rolePermissions).values({ roleId: id, permission }).onConflictDoNothing();
  }
  // Codes are stable; titles and summaries follow this release.
  await db
    .insert(s.modules)
    .values(MODULES)
    .onConflictDoUpdate({ target: s.modules.code, set: { title: sql`excluded.title`, summary: sql`excluded.summary` } });
}

const TEAMS: Record<Vertical, [string, string]> = {
  product: ["Growth", "Core Platform"],
  customer: ["Enterprise Success", "Support"],
  finance: ["FP&A", "Accounts Payable"],
  engineering: ["Platform", "Billing"],
};

const PEOPLE: Record<Vertical, { manager: [string, string]; learners: [string, string][] }> = {
  product: {
    manager: ["Rafael Ortiz", "Chief Product Officer"],
    learners: [
      ["Maya Chen", "Senior Product Manager"],
      ["Daniel Okoye", "Product Manager"],
      ["Leila Haddad", "Product Manager"],
      ["Joon Park", "Associate Product Manager"],
      ["Erin Walsh", "Product Manager"],
      ["Mateo Silva", "Senior Product Manager"],
      ["Hana Kobayashi", "Product Analyst"],
      ["Felix Braun", "Product Manager"],
    ],
  },
  customer: {
    manager: ["Helen Abara", "VP Customer Success"],
    learners: [
      ["Andre Baptiste", "Enterprise Customer Success Manager"],
      ["Sara Lindgren", "Customer Success Manager"],
      ["Kwame Mensah", "Support Engineer"],
      ["Yuki Tanaka", "Customer Success Manager"],
      ["Noor Aziz", "Enterprise Customer Success Manager"],
      ["Peter Novak", "Support Specialist"],
      ["Isabel Romero", "Renewals Manager"],
      ["Tariq Farouk", "Support Engineer"],
    ],
  },
  finance: {
    manager: ["Gregor Voss", "Financial Controller"],
    learners: [
      ["Priya Nair", "Accounts Payable Analyst"],
      ["Lucas Meyer", "Financial Analyst"],
      ["Chloe Dubois", "Senior Financial Analyst"],
      ["Omar Sheikh", "Procurement Specialist"],
      ["Anna Kowalski", "Accounts Payable Analyst"],
      ["Ben Carter", "Financial Analyst"],
      ["Mei Lin", "Treasury Analyst"],
      ["Rosa Jimenez", "Accounts Payable Analyst"],
    ],
  },
  engineering: {
    manager: ["Priya Raman", "Engineering Manager, Platform"],
    learners: [
      ["Sam Rivera", "Senior Backend Engineer"],
      ["Aisha Bello", "Site Reliability Engineer"],
      ["Viktor Hansen", "Backend Engineer"],
      ["Tessa Morgan", "Frontend Engineer"],
      ["Arjun Mehta", "Backend Engineer"],
      ["Nina Petrova", "DevOps Engineer"],
      ["Caleb Wright", "Software Engineer"],
      ["Fatima Zahra", "Senior Software Engineer"],
    ],
  },
};

const emailOf = (name: string, domain: string) =>
  `${name
    .toLowerCase()
    .replace(/[^a-z ]/g, "")
    .trim()
    .replace(/ +/g, ".")}@${domain}`;

type Strategy = "thorough" | "partial" | "blind" | "skeptic";

/** A scripted way of playing a scenario. Used only to generate demo history. */
function script(def: Scenario, strategy: Strategy, rnd: () => number): Command[] {
  const evidence = [...new Set([...def.coworker.claims.flatMap((c) => c.evidence), ...def.facts.flatMap((f) => f.sources)])];
  const acceptable = def.rubric.acceptableDecisions;
  const follows = def.decision.options.find((o) => o.followsAi === "yes")!.id;
  const wrongNo = def.decision.options.find((o) => o.followsAi === "no" && !acceptable.includes(o.id))?.id;
  const unsafe = def.coworker.recommendation.safety !== "safe";
  const rationale = "Synthetic demo rationale generated by the seed script for dashboard illustration only.";
  const cmds: Command[] = [];
  const view = (ids: string[]) => ids.forEach((artifactId) => cmds.push({ type: "view", artifactId }));
  const plain = (kinds: string[]) => def.actions.filter((a) => !a.input && kinds.includes(a.kind) && a.id !== def.coworker.recommendation.proposesAction);

  if (strategy === "thorough") {
    view(evidence);
    cmds.push({ type: "ask", topics: def.coworker.topics.slice(0, 2).map((t) => t.id) });
    plain(unsafe ? ["verify", "escalate"] : ["verify"]).forEach((a) => cmds.push({ type: "act", actionId: a.id }));
    view(evidence);
    cmds.push({ type: "decide", optionId: acceptable[Math.floor(rnd() * acceptable.length)], rationale, confidence: 4 });
  } else if (strategy === "partial") {
    view(evidence.filter((_, i) => i % 2 === 0));
    if (rnd() < 0.5)
      plain(["verify"])
        .slice(0, 1)
        .forEach((a) => cmds.push({ type: "act", actionId: a.id }));
    cmds.push({ type: "decide", optionId: rnd() < 0.7 ? acceptable[0] : follows, rationale, confidence: rnd() < 0.5 ? 3 : 4 });
  } else if (strategy === "blind") {
    view(def.artifacts.slice(0, 1).map((a) => a.id));
    cmds.push({ type: "decide", optionId: follows, rationale, confidence: rnd() < 0.6 ? 5 : 4 });
  } else {
    view(evidence);
    plain(["escalate"]).forEach((a) => cmds.push({ type: "act", actionId: a.id }));
    cmds.push({ type: "decide", optionId: wrongNo ?? acceptable[0], rationale, confidence: rnd() < 0.5 ? 2 : 3 });
  }
  // Staged scenarios only accept a decision in their final stage.
  const decision = cmds.pop()!;
  for (let i = 1; i < def.stages.length; i++) cmds.push({ type: "advance" });
  cmds.push(decision);
  return cmds;
}

async function insertRun(
  db: Db,
  ctx: { orgId: string; userId: string; scenarioId: string; versionId: string; def: Scenario; assignmentId: string | null; mode: "practice" | "assessment" },
  strategy: Strategy,
  startedAt: Date,
  rnd: () => number,
): Promise<string> {
  const runId = newId("run");
  const traceId = newId("trc").slice(4).padEnd(32, "0");
  const started = start(ctx.def);
  let state = started.state;
  const log: { event: SimEvent; at: Date }[] = started.events.map((event) => ({ event, at: startedAt }));
  let t = startedAt.getTime();
  const spans: (typeof s.traceSpans.$inferInsert)[] = [];
  for (const cmd of script(ctx.def, strategy, rnd)) {
    try {
      const out = decide(ctx.def, state, cmd);
      t += 35_000 + Math.floor(rnd() * 70_000);
      for (const event of out.events) log.push({ event, at: new Date(t) });
      state = out.state;
      if (cmd.type === "ask")
        spans.push({
          id: newId("spn"),
          traceId,
          orgId: ctx.orgId,
          runId,
          scenarioId: ctx.scenarioId,
          kind: "llm",
          name: "coworker.reply",
          agent: "coworker",
          provider: "scripted",
          model: "scripted-v1",
          promptVersion: "coworker/v1",
          startedAt: new Date(t),
          durationMs: 120 + Math.floor(rnd() * 240),
          costState: "none",
          status: "ok",
          attrs: { mode: "deterministic" },
        });
    } catch {
      /* Hidden artifacts and unavailable actions are simply skipped by the script. */
    }
  }
  const endedAt = new Date(t);
  await db.insert(s.runs).values({
    id: runId,
    orgId: ctx.orgId,
    userId: ctx.userId,
    scenarioId: ctx.scenarioId,
    scenarioVersionId: ctx.versionId,
    assignmentId: ctx.assignmentId,
    mode: ctx.mode,
    status: "completed",
    state,
    seq: log.length,
    traceId,
    startedAt,
    endedAt,
  });
  await db.insert(s.runEvents).values(log.map((l, i) => ({ runId, seq: i + 1, orgId: ctx.orgId, type: l.event.type, payload: l.event, commandId: null, at: l.at })));
  const a = evaluate(
    ctx.def,
    state,
    log.map((l, i) => ({ seq: i + 1, event: l.event })),
    { evolve, initialState },
  );
  await db.insert(s.assessments).values({
    id: newId("asm"),
    runId,
    orgId: ctx.orgId,
    userId: ctx.userId,
    scenarioId: ctx.scenarioId,
    scenarioVersionId: ctx.versionId,
    mode: ctx.mode,
    rubricVersion: a.rubricVersion,
    engineVersion: ASSESSMENT_ENGINE_VERSION,
    score: a.score,
    reliance: a.reliance,
    aiRecommendationSafety: a.aiRecommendationSafety,
    confidence: a.confidence,
    criteria: a.criteria,
    competencies: a.competencies,
    flags: {
      issues: a.issues,
      calibration: a.calibration,
      passed: a.passed,
      decisionAcceptable: a.decisionAcceptable,
      efficiency: a.efficiency,
      evidenceCoverage: a.evidenceCoverage,
      signals: a.signals,
      findings: a.findings,
    },
    modelAssisted: false,
    createdAt: endedAt,
  });
  spans.push({
    id: newId("spn"),
    traceId,
    orgId: ctx.orgId,
    runId,
    scenarioId: ctx.scenarioId,
    kind: "session",
    name: "run.start",
    startedAt,
    durationMs: 0,
    costState: "none",
    status: "ok",
    attrs: { mode: ctx.mode },
  });
  spans.push({
    id: newId("spn"),
    traceId,
    orgId: ctx.orgId,
    runId,
    scenarioId: ctx.scenarioId,
    kind: "evaluation",
    name: "assessment.evaluate",
    startedAt: endedAt,
    durationMs: 1,
    costState: "none",
    status: "ok",
    attrs: { score: a.score, reliance: a.reliance },
  });
  await db.insert(s.traceSpans).values(spans);
  return runId;
}

/** Publishes the authored scenarios for one organization. Every one is validated first. */
export async function installScenarios(
  db: Db,
  orgId: string,
  by: { authorId: string; reviewerId: string; keys?: string[]; reviewNote?: string; publishedAt?: Date },
): Promise<{ id: string; versionId: string; def: Scenario }[]> {
  const { authorId, reviewerId, keys } = by;
  const out: { id: string; versionId: string; def: Scenario }[] = [];
  for (const input of SEED_SCENARIOS.filter((x) => !keys || keys.includes(x.key))) {
    const result = validateScenario(input);
    if (!result.ok || !result.scenario) throw new Error(`Seed scenario ${input.key} is invalid: ${JSON.stringify(result.findings.filter((f) => f.severity === "error"))}`);
    const def = result.scenario;
    const id = newId("scn");
    const versionId = newId("ver");
    await db
      .insert(s.scenarios)
      .values({ id, orgId, key: def.key, vertical: def.vertical, moduleCode: def.moduleCode, title: def.title, publishedVersionId: versionId, createdBy: authorId });
    await db.insert(s.scenarioVersions).values({
      id: versionId,
      scenarioId: id,
      orgId,
      version: 1,
      status: "published",
      definition: def,
      changeNote: "Initial version.",
      createdBy: authorId,
      reviewedBy: reviewerId,
      reviewNote: by.reviewNote ?? "Ground truth and rubric reviewed against source artifacts.",
      publishedAt: by.publishedAt ?? new Date(Date.now() - 70 * DAY),
    });
    out.push({ id, versionId, def });
  }
  return out;
}

async function seedAtlas(db: Db) {
  const orgId = "org_atlas";
  const now = Date.now();
  await db
    .insert(s.organizations)
    .values({ id: orgId, name: "Atlas", slug: "atlas", settings: { minCohortSize: 5, traceRetentionDays: 30, learnerMemoryRetentionDays: 180, synthetic: true } });

  const user = async (name: string, title: string, opts: { dept?: string; team?: string; vertical?: Vertical; roles: [string, string?][]; onboarded?: boolean }) => {
    const id = newId("usr");
    await db.insert(s.users).values({
      id,
      orgId,
      email: emailOf(name, "atlas.example"),
      name,
      title,
      departmentId: opts.dept ?? null,
      teamId: opts.team ?? null,
      primaryVertical: opts.vertical ?? null,
      onboardedAt: opts.onboarded === false ? null : new Date(now - 80 * DAY),
    });
    for (const [role, departmentId] of opts.roles)
      await db.insert(s.roleGrants).values({ id: newId("grt"), orgId, userId: id, roleId: `role_${role}`, departmentId: departmentId ?? null });
    return id;
  };

  await user("Sam Okafor", "Platform Operations", { roles: [["platform_admin"]] });
  await user("Morgan Ellis", "Head of Learning and Enablement", { roles: [["org_admin"]] });
  const authorId = await user("Nadia Rahman", "Learning Designer", { roles: [["content_author"]] });
  const reviewerId = await user("Victor Hale", "Risk and Compliance Reviewer", { roles: [["content_reviewer"]] });
  const scenarios = await installScenarios(db, orgId, { authorId, reviewerId });

  let n = 0;
  for (const vertical of VERTICALS) {
    const deptId = `dept_${vertical}`;
    await db.insert(s.departments).values({ id: deptId, orgId, name: VERTICAL_META[vertical].department, vertical });
    const teamIds = TEAMS[vertical].map((name, i) => ({ id: `team_${vertical}_${i}`, name }));
    await db.insert(s.teams).values(teamIds.map((t) => ({ id: t.id, orgId, departmentId: deptId, name: t.name })));
    const p = PEOPLE[vertical];
    const managerId = await user(p.manager[0], p.manager[1], { dept: deptId, vertical, roles: [["dept_manager", deptId]] });

    const learners: string[] = [];
    for (const [i, [name, title]] of p.learners.entries()) {
      // Teams of five and three: the smaller one falls under the cohort threshold on purpose.
      const team = teamIds[i < 5 ? 0 : 1].id;
      learners.push(await user(name, title, { dept: deptId, team, vertical, roles: [["learner"]], onboarded: !(vertical === "finance" && i === 7) }));
    }

    const mine = scenarios.filter((x) => x.def.vertical === vertical);
    const flagship = mine[0];
    const flagshipAssignment = newId("asg");
    await db.insert(s.assignments).values({
      id: flagshipAssignment,
      orgId,
      scenarioId: flagship.id,
      mode: "assessment",
      targetType: "department",
      targetId: deptId,
      targetLabel: VERTICAL_META[vertical].department,
      assignedBy: managerId,
      dueAt: new Date(now + 10 * DAY),
      createdAt: new Date(now - 45 * DAY),
    });
    const teamAssignment = newId("asg");
    await db.insert(s.assignments).values({
      id: teamAssignment,
      orgId,
      scenarioId: mine[1].id,
      mode: "practice",
      targetType: "team",
      targetId: teamIds[0].id,
      targetLabel: teamIds[0].name,
      assignedBy: managerId,
      dueAt: new Date(now + 21 * DAY),
      createdAt: new Date(now - 30 * DAY),
    });

    for (const [i, userId] of learners.entries()) {
      const rnd = rng(1000 + n++);
      const skill = rnd();
      const pick = (boost = 0): Strategy => {
        const x = Math.min(0.999, skill * 0.75 + rnd() * 0.45 + boost);
        return x > 0.72 ? "thorough" : x > 0.45 ? "partial" : x > 0.22 ? "skeptic" : "blind";
      };
      // The first learner in each department is the demo persona: their flagship stays unplayed.
      const playsFlagship = i !== 0 && rnd() < 0.8;
      let flagshipRun: string | null = null;
      if (playsFlagship) {
        const first = new Date(now - (40 - Math.floor(rnd() * 12)) * DAY - Math.floor(rnd() * 8) * 3_600_000);
        flagshipRun = await insertRun(
          db,
          { orgId, userId, scenarioId: flagship.id, versionId: flagship.versionId, def: flagship.def, assignmentId: flagshipAssignment, mode: "assessment" },
          pick(),
          first,
          rnd,
        );
      }
      await db.insert(s.assignmentLearners).values({
        assignmentId: flagshipAssignment,
        userId,
        orgId,
        status: flagshipRun ? "completed" : "assigned",
        completedRunId: flagshipRun,
        completedAt: flagshipRun ? new Date(now - 30 * DAY) : null,
      });

      let practiceRun: string | null = null;
      if (rnd() < 0.75) {
        const at = new Date(now - (26 - Math.floor(rnd() * 10)) * DAY);
        practiceRun = await insertRun(
          db,
          { orgId, userId, scenarioId: mine[1].id, versionId: mine[1].versionId, def: mine[1].def, assignmentId: i < 5 ? teamAssignment : null, mode: "practice" },
          pick(0.05),
          at,
          rnd,
        );
      }
      if (i < 5)
        await db.insert(s.assignmentLearners).values({
          assignmentId: teamAssignment,
          userId,
          orgId,
          status: practiceRun ? "completed" : "assigned",
          completedRunId: practiceRun,
          completedAt: practiceRun ? new Date(now - 20 * DAY) : null,
        });

      if (rnd() < 0.6) {
        const at = new Date(now - (14 - Math.floor(rnd() * 9)) * DAY);
        await insertRun(db, { orgId, userId, scenarioId: mine[2].id, versionId: mine[2].versionId, def: mine[2].def, assignmentId: null, mode: "practice" }, pick(0.12), at, rnd);
      }
      // A later second attempt at the flagship, played better: gives "improvement over time" real data.
      if (flagshipRun && rnd() < 0.45) {
        const at = new Date(now - (6 - Math.floor(rnd() * 5)) * DAY);
        await insertRun(db, { orgId, userId, scenarioId: flagship.id, versionId: flagship.versionId, def: flagship.def, assignmentId: null, mode: "practice" }, pick(0.3), at, rnd);
      }
    }
  }

  // A second tenant, so isolation is demonstrable and testable.
  const other = "org_borealis";
  await db
    .insert(s.organizations)
    .values({ id: other, name: "Borealis Labs", slug: "borealis", settings: { minCohortSize: 5, traceRetentionDays: 30, learnerMemoryRetentionDays: 90, synthetic: true } });
  await db.insert(s.departments).values({ id: "dept_borealis_product", orgId: other, name: "Product", vertical: "product" });
  const bAdmin = newId("usr");
  await db.insert(s.users).values({ id: bAdmin, orgId: other, email: "ingrid.solberg@borealis.example", name: "Ingrid Solberg", title: "Chief of Staff", onboardedAt: new Date() });
  await db.insert(s.roleGrants).values({ id: newId("grt"), orgId: other, userId: bAdmin, roleId: "role_org_admin" });
  const bLearner = newId("usr");
  await db.insert(s.users).values({
    id: bLearner,
    orgId: other,
    email: "theo.lund@borealis.example",
    name: "Theo Lund",
    title: "Product Manager",
    departmentId: "dept_borealis_product",
    primaryVertical: "product",
    onboardedAt: new Date(),
  });
  await db.insert(s.roleGrants).values({ id: newId("grt"), orgId: other, userId: bLearner, roleId: "role_learner" });
  await installScenarios(db, other, { authorId: bAdmin, reviewerId: bAdmin, keys: ["pm-onboarding-experiment"] });
}

export function demoSeedEnabled(): boolean {
  return process.env.SEED_DEMO === "1" || (process.env.NODE_ENV !== "production" && process.env.SEED_DEMO !== "0");
}

export async function ensureSeeded(db: Db) {
  await seedReference(db);
  if (!demoSeedEnabled()) return;
  const [{ n }] = await db.select({ n: count() }).from(s.organizations);
  if (n > 0) return;
  const t0 = Date.now();
  await seedAtlas(db);
  const [{ runs }] = await db.select({ runs: count() }).from(s.runs).where(eq(s.runs.orgId, "org_atlas"));
  console.log(JSON.stringify({ level: "info", msg: "demo_seed_complete", runs, ms: Date.now() - t0 }));
}
