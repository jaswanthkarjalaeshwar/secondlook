import { asc, eq } from "drizzle-orm";
import { coach, type Coaching } from "../ai/agents";
import type { AssessmentResult, CriterionResult, Reliance } from "../assessment/evaluate";
import { AuthError, type Actor } from "../auth/permissions";
import { getDb, schema } from "../db/client";
import type { RunState } from "./engine";
import { getRunForReview, listEvents, loadDefinition } from "./service";
import { phasesInLog } from "./protocol";
import { buildTimeline } from "./timeline";

type StoredFlags = Pick<AssessmentResult, "issues" | "calibration" | "passed" | "decisionAcceptable" | "efficiency" | "evidenceCoverage"> &
  Partial<Pick<AssessmentResult, "signals" | "findings">>;

/**
 * Everything a person needs to review a finished session: what was seen, what the AI said, what
 * was done, which branch ran, and why each criterion scored as it did. Only available once the
 * run is complete, which is what keeps answers out of active sessions.
 */
export async function reviewData(actor: Actor, runId: string) {
  const db = await getDb();
  const { run, ownerName, isOwner } = await getRunForReview(actor, runId);
  if (run.status !== "completed") throw new AuthError(404, "This session is not finished yet.");
  const def = await loadDefinition(db, run.scenarioVersionId, actor.orgId);
  const state = run.state as RunState;
  const [a] = await db.select().from(schema.assessments).where(eq(schema.assessments.runId, runId));
  if (!a) throw new AuthError(404, "No assessment was recorded for this session.");
  const [version] = await db.select({ version: schema.scenarioVersions.version }).from(schema.scenarioVersions).where(eq(schema.scenarioVersions.id, run.scenarioVersionId));
  const events = await listEvents(db, runId, actor.orgId);
  const chat = await db.select().from(schema.chatMessages).where(eq(schema.chatMessages.runId, runId)).orderBy(asc(schema.chatMessages.createdAt));
  const flags = a.flags as StoredFlags;
  const criteria = a.criteria as CriterionResult[];

  // Coaching is generated once and stored. It explains the result; it cannot alter it.
  let coaching = a.coaching as Coaching | null;
  if (!coaching) {
    const result = {
      ...flags,
      rubricVersion: a.rubricVersion,
      engineVersion: a.engineVersion,
      score: a.score,
      reliance: a.reliance as Reliance,
      aiRecommendationSafety: a.aiRecommendationSafety as AssessmentResult["aiRecommendationSafety"],
      confidence: a.confidence ?? 0,
      criteria,
      competencies: a.competencies as AssessmentResult["competencies"],
    };
    // Stored results from before signals and findings existed lack those fields; coaching does not read them.
    coaching = await coach(def, result as unknown as AssessmentResult, { traceId: run.traceId, orgId: actor.orgId, runId, scenarioId: run.scenarioId });
    await db
      .update(schema.assessments)
      .set({ coaching, modelAssisted: coaching.source === "model" })
      .where(eq(schema.assessments.id, a.id));
  }

  const ending = def.endings.find((e) => e.id === state.endingId)!;
  const option = def.decision.options.find((o) => o.id === state.decision?.optionId);
  return {
    run: { id: run.id, mode: run.mode, startedAt: run.startedAt, endedAt: run.endedAt, traceId: run.traceId, scenarioId: run.scenarioId, explorationOf: run.explorationOf },
    objective: def.objective,
    brief: def.brief,
    /** The lifecycle phases this session passed through, read from its event log. */
    phases: phasesInLog(events.map((e) => e.event)),
    /** The last step an exploration may start from: just before the decision was made. */
    lastExplorableSeq: Math.max(1, (events.find((e) => e.event.type === "decision.submitted" || e.event.type === "decision.proposed")?.seq ?? events.length + 1) - 1),
    stages: def.stages.map((s) => ({ id: s.id, title: s.title })),
    ownerName,
    isOwner,
    scenario: { title: def.title, vertical: def.vertical, version: version?.version ?? 1, coworker: def.coworker.name, recommendation: def.coworker.recommendation.summary },
    ending,
    decision: { label: option?.label ?? "", rationale: isOwner ? (state.decision?.rationale ?? "") : null, confidence: state.decision?.confidence ?? 0 },
    assessment: {
      score: a.score,
      passed: flags.passed,
      reliance: a.reliance as Reliance,
      safety: a.aiRecommendationSafety,
      calibration: flags.calibration,
      rubricVersion: a.rubricVersion,
      engineVersion: a.engineVersion,
      modelAssistedScore: false,
      criteria,
      competencies: a.competencies as AssessmentResult["competencies"],
      efficiency: flags.efficiency,
      coverage: flags.evidenceCoverage,
      issues: flags.issues,
      signals: flags.signals ?? [],
      findings: flags.findings ?? null,
    },
    coaching,
    claims: def.coworker.claims.map((c) => ({
      ...c,
      // The learner's own notebook entry for this claim, shown beside the truth. Never scored.
      yourRead: state.marks?.[c.id]?.verdict ?? null,
      evidence: c.evidence.map((id) => ({ id, title: def.artifacts.find((x) => x.id === id)?.title ?? id, viewed: state.viewed.includes(id) })),
    })),
    facts: def.facts,
    available: def.artifacts.map((x) => ({ id: x.id, title: x.title, viewed: state.viewed.includes(x.id) })),
    timeline: buildTimeline(def, events, true),
    chat: isOwner ? chat.map((m) => ({ role: m.role, text: m.text })) : chat.filter((m) => m.role === "assistant").map((m) => ({ role: m.role, text: m.text })),
    opening: def.coworker.opening,
  };
}

export type ReviewData = Awaited<ReturnType<typeof reviewData>>;
