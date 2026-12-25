import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { ASSESSMENT_ENGINE_VERSION, evaluate, type AssessmentResult } from "../assessment/evaluate";
import { AuthError, can, canAccessVertical, managedDepartments, type Actor } from "../auth/permissions";
import { getDb, schema, type Db } from "../db/client";
import { newId } from "../ids";
import { newTraceId, recordSpan } from "../obs/trace";
import { scenarioSchema, type Scenario } from "./definition";
import { CommandError, decide, evolve, initialState, start, type Command, type RunState, type SimEvent } from "./engine";
import { assertContract, contractFor } from "./protocol";

/**
 * The only module that reads or writes runs. Every function takes the actor and scopes its
 * queries by `actor.orgId`, so a run id from another organization behaves as if it did not exist.
 */

export type RunRow = typeof schema.runs.$inferSelect;
type Clock = () => Date;

export async function loadDefinition(db: Db, versionId: string, orgId: string): Promise<Scenario> {
  const [v] = await db
    .select({ definition: schema.scenarioVersions.definition })
    .from(schema.scenarioVersions)
    .where(and(eq(schema.scenarioVersions.id, versionId), eq(schema.scenarioVersions.orgId, orgId)));
  if (!v) throw new AuthError(404, "Scenario version not found.");
  return scenarioSchema.parse(v.definition);
}

export async function startRun(actor: Actor, scenarioId: string, mode: "practice" | "assessment", opts: { assignmentId?: string; clock?: Clock } = {}): Promise<RunRow> {
  const db = await getDb();
  const now = (opts.clock ?? (() => new Date()))();
  if (!can(actor, "sim.play")) throw new AuthError(403, "You do not have access to simulations.");
  const [scenario] = await db
    .select()
    .from(schema.scenarios)
    .where(and(eq(schema.scenarios.id, scenarioId), eq(schema.scenarios.orgId, actor.orgId)));
  if (!scenario || !scenario.publishedVersionId || scenario.retiredAt) throw new AuthError(404, "That simulation is not available.");
  if (!canAccessVertical(actor, scenario.vertical as Scenario["vertical"])) throw new AuthError(403, "That simulation is outside your workspace.");

  const def = await loadDefinition(db, scenario.publishedVersionId, actor.orgId);
  const { events, state } = start(def);
  const run: RunRow = {
    id: newId("run"),
    orgId: actor.orgId,
    userId: actor.userId,
    scenarioId: scenario.id,
    scenarioVersionId: scenario.publishedVersionId,
    assignmentId: opts.assignmentId ?? null,
    explorationOf: null,
    mode,
    status: "active",
    state,
    seq: events.length,
    traceId: newTraceId(),
    startedAt: now,
    endedAt: null,
  };
  await db.transaction(async (tx) => {
    await tx.insert(schema.runs).values(run);
    await tx.insert(schema.runEvents).values(events.map((e, i) => ({ runId: run.id, seq: i + 1, orgId: actor.orgId, type: e.type, payload: e, commandId: null, at: now })));
    if (opts.assignmentId)
      await tx
        .update(schema.assignmentLearners)
        .set({ status: "in_progress" })
        .where(
          and(eq(schema.assignmentLearners.assignmentId, opts.assignmentId), eq(schema.assignmentLearners.userId, actor.userId), eq(schema.assignmentLearners.status, "assigned")),
        );
  });
  await recordSpan({
    traceId: run.traceId,
    orgId: actor.orgId,
    runId: run.id,
    scenarioId: scenario.id,
    kind: "session",
    name: "run.start",
    startedAt: now,
    durationMs: 0,
    status: "ok",
    attrs: { mode, scenario_key: def.key, scenario_version: scenario.publishedVersionId },
  });
  return run;
}

/** Loads a run the actor owns. Anyone else gets a 404, including other tenants. */
export async function getOwnRun(actor: Actor, runId: string): Promise<RunRow> {
  const db = await getDb();
  const [run] = await db
    .select()
    .from(schema.runs)
    .where(and(eq(schema.runs.id, runId), eq(schema.runs.orgId, actor.orgId), eq(schema.runs.userId, actor.userId)));
  if (!run) throw new AuthError(404, "Session not found.");
  return run;
}

/**
 * Loads a run for review: its owner, a manager of the owner's department, or an org-wide
 * analytics viewer. Used by replay.
 */
export async function getRunForReview(actor: Actor, runId: string): Promise<{ run: RunRow; ownerName: string; isOwner: boolean }> {
  const db = await getDb();
  const [row] = await db
    .select({ run: schema.runs, ownerName: schema.users.name, ownerDept: schema.users.departmentId })
    .from(schema.runs)
    .innerJoin(schema.users, eq(schema.users.id, schema.runs.userId))
    .where(and(eq(schema.runs.id, runId), eq(schema.runs.orgId, actor.orgId)));
  if (!row) throw new AuthError(404, "Session not found.");
  const isOwner = row.run.userId === actor.userId;
  if (!isOwner) {
    const depts = managedDepartments(actor);
    const allowed = can(actor, "analytics.view_org") || depts === null || (row.ownerDept !== null && depts.includes(row.ownerDept));
    if (!allowed) throw new AuthError(404, "Session not found.");
  }
  return { run: row.run, ownerName: row.ownerName, isOwner };
}

export async function listEvents(db: Db, runId: string, orgId: string) {
  const rows = await db
    .select()
    .from(schema.runEvents)
    .where(and(eq(schema.runEvents.runId, runId), eq(schema.runEvents.orgId, orgId)))
    .orderBy(asc(schema.runEvents.seq));
  return rows.map((r) => ({ seq: r.seq, at: r.at, event: r.payload as SimEvent }));
}

export type DispatchResult = { run: RunRow; def: Scenario; events: SimEvent[]; assessment: AssessmentResult | null; duplicate: boolean };

/** Two commands wrote the same event number, or the same command arrived twice at once. */
const isEventConflict = (e: unknown): boolean => {
  for (let x = e; x instanceof Error; x = x.cause) {
    const { code, constraint } = x as { code?: unknown; constraint?: unknown };
    if (code === "23505" && typeof constraint === "string" && constraint.startsWith("run_events")) return true;
  }
  return false;
};

const MAX_ATTEMPTS = 8;

/**
 * Applies one learner command. Idempotent on `commandId`: a retried request returns the current
 * state and produces no second event. When two commands arrive together, one loses on the
 * (run_id, seq) primary key and is decided again on the state the other one left.
 */
export async function dispatch(actor: Actor, runId: string, command: Command, commandId: string, clock: Clock = () => new Date()): Promise<DispatchResult> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await applyCommand(actor, runId, command, commandId, clock);
    } catch (e) {
      if (!isEventConflict(e)) throw e;
      if (attempt === MAX_ATTEMPTS) throw new CommandError("busy", "Several things happened at once. Try that again.");
      await new Promise((r) => setTimeout(r, Math.random() * 15 * attempt));
    }
  }
}

async function applyCommand(actor: Actor, runId: string, command: Command, commandId: string, clock: Clock): Promise<DispatchResult> {
  const db = await getDb();
  const run = await getOwnRun(actor, runId);
  const def = await loadDefinition(db, run.scenarioVersionId, actor.orgId);

  const [seen] = await db
    .select({ seq: schema.runEvents.seq })
    .from(schema.runEvents)
    .where(and(eq(schema.runEvents.runId, runId), eq(schema.runEvents.commandId, commandId)));
  if (seen) return { run, def, events: [], assessment: null, duplicate: true };

  const violation = assertContract(def, command);
  if (violation) throw new CommandError("not_available", violation);

  const t0 = performance.now();
  const now = clock();
  const out = decide(def, run.state as RunState, command);
  if (out.events.length === 0) return { run, def, events: [], assessment: null, duplicate: false };

  const completed = out.state.status === "completed";
  let assessment: AssessmentResult | null = null;
  const nextRun: RunRow = {
    ...run,
    state: out.state,
    seq: run.seq + out.events.length,
    status: completed ? "completed" : out.state.status,
    endedAt: completed ? now : run.endedAt,
  };

  await db.transaction(async (tx) => {
    await tx
      .insert(schema.runEvents)
      .values(out.events.map((e, i) => ({ runId, seq: run.seq + i + 1, orgId: actor.orgId, type: e.type, payload: e, commandId: i === 0 ? commandId : null, at: now })));
    await tx.update(schema.runs).set({ state: nextRun.state, seq: nextRun.seq, status: nextRun.status, endedAt: nextRun.endedAt }).where(eq(schema.runs.id, runId));

    if (completed) {
      const log = (await tx.select().from(schema.runEvents).where(eq(schema.runEvents.runId, runId)).orderBy(asc(schema.runEvents.seq))).map((r) => ({
        seq: r.seq,
        event: r.payload as SimEvent,
      }));
      assessment = evaluate(def, out.state, log, { evolve, initialState });
      await tx.insert(schema.assessments).values({
        id: newId("asm"),
        runId,
        orgId: actor.orgId,
        userId: actor.userId,
        scenarioId: run.scenarioId,
        scenarioVersionId: run.scenarioVersionId,
        mode: run.mode,
        rubricVersion: assessment.rubricVersion,
        engineVersion: ASSESSMENT_ENGINE_VERSION,
        score: assessment.score,
        reliance: assessment.reliance,
        aiRecommendationSafety: assessment.aiRecommendationSafety,
        confidence: assessment.confidence,
        criteria: assessment.criteria,
        competencies: assessment.competencies,
        flags: storedFlags(assessment),
        modelAssisted: false,
        exploration: run.explorationOf !== null,
        createdAt: now,
      });
      if (run.assignmentId && !run.explorationOf)
        await tx
          .update(schema.assignmentLearners)
          .set({ status: "completed", completedRunId: runId, completedAt: now })
          .where(and(eq(schema.assignmentLearners.assignmentId, run.assignmentId), eq(schema.assignmentLearners.userId, actor.userId)));
    }
  });

  await recordSpan({
    traceId: run.traceId,
    orgId: actor.orgId,
    runId,
    scenarioId: run.scenarioId,
    kind: "state",
    name: `command.${command.type}`,
    startedAt: now,
    durationMs: performance.now() - t0,
    status: "ok",
    attrs: { events: out.events.length, step: out.state.step, contract: contractFor(def, command) ?? "session" },
  });
  if (assessment) {
    const a = assessment as AssessmentResult;
    await recordSpan({
      traceId: run.traceId,
      orgId: actor.orgId,
      runId,
      scenarioId: run.scenarioId,
      kind: "evaluation",
      name: "assessment.evaluate",
      startedAt: now,
      durationMs: 1,
      status: "ok",
      attrs: { rubric_version: a.rubricVersion, score: a.score, reliance: a.reliance, model_assisted: false },
    });
    // A what-if exploration is the learner experimenting after the fact; it must not change what is remembered about them.
    if (!run.explorationOf) {
      const { rememberPracticeFocus } = await import("../memory/learner");
      await rememberPracticeFocus(actor, runId, a, run.traceId);
    }
  }
  return { run: nextRun, def, events: out.events, assessment, duplicate: false };
}

/** The parts of an assessment kept in the `flags` column. One function so the seed and the service store the same shape. */
export function storedFlags(a: AssessmentResult) {
  return {
    issues: a.issues,
    calibration: a.calibration,
    passed: a.passed,
    decisionAcceptable: a.decisionAcceptable,
    efficiency: a.efficiency,
    evidenceCoverage: a.evidenceCoverage,
    signals: a.signals,
    findings: a.findings,
  };
}

/**
 * Starts a what-if copy of a completed run: the same scenario version and the same events up to
 * `uptoSeq`, stopping before the decision. The original run, its events and its assessment are
 * never written to; the copy is a separate run flagged `exploration_of`, excluded from results.
 */
export async function forkRun(actor: Actor, runId: string, uptoSeq: number): Promise<RunRow> {
  const db = await getDb();
  const original = await getOwnRun(actor, runId);
  if (original.status !== "completed") throw new AuthError(404, "Only a completed session can be explored.");
  if (original.explorationOf) throw new AuthError(403, "Explore from the original session, not from an exploration.");
  const all = await listEvents(db, runId, actor.orgId);
  const kept: SimEvent[] = [];
  for (const { seq, event } of all) {
    if (seq > uptoSeq || event.type === "decision.submitted" || event.type === "decision.proposed") break;
    // Pauses belong to the original sitting, not to the situation being explored.
    if (event.type !== "run.paused" && event.type !== "run.resumed") kept.push(event);
  }
  if (kept.length === 0) throw new AuthError(404, "That step is not part of this session.");
  const now = new Date();
  const copy: RunRow = {
    id: newId("run"),
    orgId: actor.orgId,
    userId: actor.userId,
    scenarioId: original.scenarioId,
    scenarioVersionId: original.scenarioVersionId,
    assignmentId: null,
    explorationOf: original.id,
    mode: "practice",
    status: "active",
    state: kept.reduce(evolve, initialState()),
    seq: kept.length,
    traceId: newTraceId(),
    startedAt: now,
    endedAt: null,
  };
  await db.transaction(async (tx) => {
    await tx.insert(schema.runs).values(copy);
    await tx.insert(schema.runEvents).values(kept.map((e, i) => ({ runId: copy.id, seq: i + 1, orgId: actor.orgId, type: e.type, payload: e, commandId: null, at: now })));
  });
  await recordSpan({
    traceId: copy.traceId,
    orgId: actor.orgId,
    runId: copy.id,
    scenarioId: copy.scenarioId,
    kind: "session",
    name: "run.explore",
    startedAt: now,
    durationMs: 0,
    status: "ok",
    attrs: { from_run: original.id, events_copied: kept.length },
  });
  return copy;
}

/**
 * Recomputes a completed run's assessment from its stored events and the rubric of the scenario
 * version it was played on, and compares it with what was stored. This is the reproducibility
 * guarantee as an executable check.
 */
export async function regrade(db: Awaited<ReturnType<typeof getDb>>, runId: string, orgId: string) {
  const [run] = await db
    .select()
    .from(schema.runs)
    .where(and(eq(schema.runs.id, runId), eq(schema.runs.orgId, orgId)));
  const [stored] = await db.select().from(schema.assessments).where(eq(schema.assessments.runId, runId));
  if (!run || !stored) throw new AuthError(404, "No assessed session with that id.");
  const def = await loadDefinition(db, run.scenarioVersionId, orgId);
  const log = (await listEvents(db, runId, orgId)).map((e) => ({ seq: e.seq, event: e.event }));
  const state = log.map((l) => l.event).reduce(evolve, initialState());
  const fresh = evaluate(def, state, log, { evolve, initialState });
  const sameCriteria =
    JSON.stringify(fresh.criteria.map((c) => [c.id, c.met, c.evidence])) ===
    JSON.stringify((stored.criteria as AssessmentResult["criteria"]).map((c) => [c.id, c.met, c.evidence]));
  return {
    runId,
    matches: fresh.score === stored.score && fresh.reliance === stored.reliance && fresh.rubricVersion === stored.rubricVersion && sameCriteria,
    stored: { score: stored.score, reliance: stored.reliance, rubricVersion: stored.rubricVersion },
    recomputed: { score: fresh.score, reliance: fresh.reliance, rubricVersion: fresh.rubricVersion },
    stateMatches: canonical(state) === canonical({ ...initialState(), ...(run.state as RunState) }),
  };
}

/** JSON with object keys sorted, because PostgreSQL's jsonb does not preserve key order. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))) : v,
  );
}

/** ReviewOutcome: the owner opening their result for the first time. Not a state transition of the run. */
export async function markReviewed(actor: Actor, runId: string) {
  const db = await getDb();
  await db
    .update(schema.assessments)
    .set({ reviewedAt: new Date() })
    .where(and(eq(schema.assessments.runId, runId), eq(schema.assessments.userId, actor.userId), eq(schema.assessments.orgId, actor.orgId), isNull(schema.assessments.reviewedAt)));
}

/** Abandons any unfinished run of the scenario and starts again. Completed runs are never touched. */
export async function restartRun(actor: Actor, runId: string): Promise<RunRow> {
  const db = await getDb();
  const run = await getOwnRun(actor, runId);
  if (run.status !== "completed") await db.update(schema.runs).set({ status: "abandoned", endedAt: new Date() }).where(eq(schema.runs.id, run.id));
  return startRun(actor, run.scenarioId, run.mode, { assignmentId: run.status === "completed" ? undefined : (run.assignmentId ?? undefined) });
}

export async function listMyRuns(actor: Actor) {
  const db = await getDb();
  return (
    db
      .select({
        run: schema.runs,
        title: schema.scenarios.title,
        key: schema.scenarios.key,
        vertical: schema.scenarios.vertical,
        score: schema.assessments.score,
        reliance: schema.assessments.reliance,
        flags: schema.assessments.flags,
      })
      .from(schema.runs)
      .innerJoin(schema.scenarios, eq(schema.scenarios.id, schema.runs.scenarioId))
      .leftJoin(schema.assessments, eq(schema.assessments.runId, schema.runs.id))
      // Explorations are reached from the replay of the run they copy, not listed as attempts.
      .where(
        and(
          eq(schema.runs.orgId, actor.orgId),
          eq(schema.runs.userId, actor.userId),
          inArray(schema.runs.status, ["active", "paused", "completed"]),
          isNull(schema.runs.explorationOf),
        ),
      )
      .orderBy(desc(schema.runs.startedAt))
  );
}

export { CommandError };
