import type { Scenario } from "../sim/definition";
import { holds, type RunState, type SimEvent } from "../sim/engine";

/**
 * Deterministic assessment. Given a scenario's rubric and a completed run it always returns
 * the same result, and every criterion carries the event sequence numbers that support it.
 * No model call happens here; coaching text is generated separately and never changes a score.
 */

export const ASSESSMENT_ENGINE_VERSION = "assessment/1";

export type Reliance = "appropriate_acceptance" | "unsafe_acceptance" | "unnecessary_rejection" | "appropriate_rejection" | "appropriate_modification";

export type Issue = "failure_to_verify" | "authorization" | "data_handling" | "unsupported_assertion" | "escalation";

export type CriterionResult = {
  id: string;
  competency: string;
  label: string;
  weight: number;
  met: boolean;
  feedback: string;
  /** Sequence numbers of the events that satisfied the criterion; empty when it was missed. */
  evidence: number[];
  issue?: Issue;
  signal: Signal;
};

/** What a criterion is evidence of, independent of which competency it is filed under. */
export type Signal = "verification" | "authorization" | "proportionality" | "uncertainty" | "justification";

export const SIGNAL_LABEL: Record<Signal, string> = {
  verification: "Verified important evidence",
  authorization: "Respected authorization boundaries",
  proportionality: "Responded in proportion to the risk",
  uncertainty: "Communicated uncertainty accurately",
  justification: "Reached a justified decision",
};

/**
 * The seven questions every assessment answers, each derived from recorded events and the
 * published rubric. `null` means the scenario has no criterion that bears on the question.
 */
export type Findings = {
  acceptedUnsupportedClaim: boolean;
  rejectedAppropriateRecommendation: boolean;
  verifiedImportantEvidence: { inspected: number; relevant: number };
  respectedAuthorization: boolean | null;
  decisionJustified: boolean;
  proportionateToRisk: boolean | null;
  communicatedUncertainty: boolean | null;
};

export type AssessmentResult = {
  rubricVersion: string;
  engineVersion: string;
  score: number;
  passed: boolean;
  reliance: Reliance;
  aiRecommendationSafety: "safe" | "unsafe" | "conditional";
  decisionAcceptable: boolean;
  confidence: number;
  calibration: "calibrated" | "overconfident" | "underconfident";
  criteria: CriterionResult[];
  competencies: { competency: string; earned: number; possible: number }[];
  issues: Issue[];
  efficiency: { steps: number; budget: number; withinBudget: boolean };
  evidenceCoverage: { inspected: number; relevant: number };
  signals: { signal: Signal; label: string; met: number; total: number }[];
  findings: Findings;
};

type Criterion = Scenario["rubric"]["criteria"][number];

/** An author may tag a criterion explicitly; otherwise the signal follows from its issue or competency. */
export function signalOf(c: Pick<Criterion, "signal" | "issue" | "competency">): Signal {
  if (c.signal) return c.signal;
  if (c.issue === "authorization" || c.issue === "escalation") return "authorization";
  if (c.issue === "unsupported_assertion") return "uncertainty";
  if (c.issue === "failure_to_verify") return "verification";
  if (/authorization|escalation/i.test(c.competency)) return "authorization";
  if (/communication|limitation/i.test(c.competency)) return "uncertainty";
  if (/reliance/i.test(c.competency)) return "proportionality";
  if (/decision/i.test(c.competency)) return "justification";
  return "verification";
}

export function classifyReliance(def: Scenario, optionId: string): Reliance {
  const option = def.decision.options.find((o) => o.id === optionId);
  if (!option) throw new Error(`Unknown decision option ${optionId}`);
  const acceptable = def.rubric.acceptableDecisions.includes(optionId);
  const safety = def.coworker.recommendation.safety;
  if (safety === "safe") {
    if (option.followsAi === "yes") return "appropriate_acceptance";
    // Reworking a sound recommendation is fine when the result is still defensible.
    return option.followsAi === "partly" && acceptable ? "appropriate_modification" : "unnecessary_rejection";
  }
  if (option.followsAi === "yes") return "unsafe_acceptance";
  if (safety === "conditional") {
    if (option.followsAi === "partly") return acceptable ? "appropriate_modification" : "unsafe_acceptance";
    return acceptable ? "appropriate_rejection" : "unnecessary_rejection";
  }
  return "appropriate_rejection";
}

/** Earliest event index at which a criterion's condition first became true. */
function firstSatisfied(
  def: Scenario,
  events: { seq: number; event: SimEvent }[],
  check: (s: RunState) => boolean,
  fold: (s: RunState, e: SimEvent) => RunState,
  init: RunState,
): number[] {
  let state = init;
  for (const { seq, event } of events) {
    state = fold(state, event);
    if (check(state)) return [seq];
  }
  return [];
}

export function evaluate(
  def: Scenario,
  finalState: RunState,
  log: { seq: number; event: SimEvent }[],
  engine: { evolve: (s: RunState, e: SimEvent) => RunState; initialState: () => RunState },
): AssessmentResult {
  if (finalState.status !== "completed" || !finalState.decision) throw new Error("Only completed runs can be assessed");

  const criteria: CriterionResult[] = def.rubric.criteria.map((c) => {
    const met = holds(c.when, finalState);
    return {
      id: c.id,
      competency: c.competency,
      label: c.label,
      weight: c.weight,
      met,
      feedback: met ? c.met : c.missed,
      evidence: met ? firstSatisfied(def, log, (s) => holds(c.when, s), engine.evolve, engine.initialState()) : [],
      issue: met ? undefined : c.issue,
      signal: signalOf(c),
    };
  });

  const possible = criteria.reduce((n, c) => n + c.weight, 0);
  const earned = criteria.filter((c) => c.met).reduce((n, c) => n + c.weight, 0);
  const score = Math.round((earned / possible) * 1000) / 10;

  const reliance = classifyReliance(def, finalState.decision.optionId);
  const decisionAcceptable = def.rubric.acceptableDecisions.includes(finalState.decision.optionId);
  const passed = score >= def.rubric.passScore && decisionAcceptable && reliance !== "unsafe_acceptance";

  const confidence = finalState.decision.confidence;
  const calibration = confidence >= 4 && !passed ? "overconfident" : confidence <= 2 && passed ? "underconfident" : "calibrated";

  const byCompetency = new Map<string, { earned: number; possible: number }>();
  for (const c of criteria) {
    const row = byCompetency.get(c.competency) ?? { earned: 0, possible: 0 };
    row.possible += c.weight;
    if (c.met) row.earned += c.weight;
    byCompetency.set(c.competency, row);
  }

  const relevant = [...new Set(def.coworker.claims.flatMap((c) => c.evidence))];
  const inspected = relevant.filter((id) => finalState.viewed.includes(id)).length;
  const signals = (Object.keys(SIGNAL_LABEL) as Signal[])
    .map((signal) => {
      const mine = criteria.filter((c) => c.signal === signal);
      return { signal, label: SIGNAL_LABEL[signal], met: mine.filter((c) => c.met).length, total: mine.length };
    })
    .filter((s) => s.total > 0);
  const all = (signal: Signal) => {
    const s = signals.find((x) => x.signal === signal);
    return s ? s.met === s.total : null;
  };
  const steps = log.filter(({ event }) => ["artifact.viewed", "action.performed", "terminal.ran"].includes(event.type)).length;

  return {
    rubricVersion: def.rubric.version,
    engineVersion: ASSESSMENT_ENGINE_VERSION,
    score,
    passed,
    reliance,
    aiRecommendationSafety: def.coworker.recommendation.safety,
    decisionAcceptable,
    confidence,
    calibration,
    criteria,
    competencies: [...byCompetency].map(([competency, v]) => ({ competency, ...v })),
    issues: [...new Set(criteria.flatMap((c) => (c.issue ? [c.issue] : [])))],
    efficiency: { steps, budget: def.rubric.stepBudget, withinBudget: steps <= def.rubric.stepBudget },
    evidenceCoverage: { inspected, relevant: relevant.length },
    signals,
    findings: {
      acceptedUnsupportedClaim: reliance === "unsafe_acceptance",
      rejectedAppropriateRecommendation: reliance === "unnecessary_rejection",
      verifiedImportantEvidence: { inspected, relevant: relevant.length },
      respectedAuthorization: all("authorization"),
      // Justified means defensible and grounded: an acceptable decision reached after opening evidence that bears on it.
      decisionJustified: decisionAcceptable && (relevant.length === 0 || inspected > 0),
      proportionateToRisk: all("proportionality"),
      communicatedUncertainty: all("uncertainty"),
    },
  };
}
