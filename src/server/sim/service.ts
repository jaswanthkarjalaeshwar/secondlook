import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { ASSESSMENT_ENGINE_VERSION, evaluate, type AssessmentResult } from "../assessment/evaluate";
import { AuthError, can, canAccessVertical, managedDepartments, type Actor } from "../auth/permissions";
import { getDb, schema, type Db } from "../db/client";
import { newId } from "../ids";
import { newTraceId, recordSpan } from "../obs/trace";
import { scenarioSchema, type Scenario } from "./definition";
import { CommandError, decide, evolve, initialState, start, type Command, type RunState, type SimEvent } from "./engine";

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

/**
 * Applies one learner command. Idempotent on `commandId`: a retried request returns the current
 * state and produces no second event. A concurrent writer loses on the (run_id, seq) primary key.
 */
export async function dispatch(actor: Actor, runId: string, command: Command, commandId: string, clock: Clock = () => new Date()): Promise<DispatchResult> {
  const db = await getDb();
  const run = await getOwnRun(actor, runId);
  const def = await loadDefinition(db, run.scenarioVersionId, actor.orgId);

  const [seen] = await db
    .select({ seq: schema.runEvents.seq })
    .from(schema.runEvents)
    .where(and(eq(schema.runEvents.runId, runId), eq(schema.runEvents.commandId, commandId)));
  if (seen) return { run, def, events: [], assessment: null, duplicate: true };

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
        flags: {
          issues: assessment.issues,
          calibration: assessment.calibration,
          passed: assessment.passed,
          decisionAcceptable: assessment.decisionAcceptable,
          efficiency: assessment.efficiency,
          evidenceCoverage: assessment.evidenceCoverage,
        },
        modelAssisted: false,
        createdAt: now,
      });
      if (run.assignmentId)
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
    attrs: { events: out.events.length, step: out.state.step },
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
    const { rememberPracticeFocus } = await import("../memory/learner");
    await rememberPracticeFocus(actor, runId, a, run.traceId);
  }
  return { run: nextRun, def, events: out.events, assessment, duplicate: false };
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
  return db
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
    .where(and(eq(schema.runs.orgId, actor.orgId), eq(schema.runs.userId, actor.userId), inArray(schema.runs.status, ["active", "paused", "completed"])))
    .orderBy(desc(schema.runs.startedAt));
}

export { CommandError };
