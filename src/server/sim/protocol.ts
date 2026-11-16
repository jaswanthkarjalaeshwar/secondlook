import { z } from "zod";
import type { Scenario } from "./definition";
import type { Command, RunState, SimEvent } from "./engine";

/**
 * The simulation protocol: one vocabulary of learner actions and one lifecycle, used by every
 * department. The command endpoint accepts exactly these shapes and nothing else, so there is no
 * request a client can send that sets a run's status, score or ending directly. A run completes
 * only by a SubmitDecision passing through the engine.
 */

export const ACTION_CONTRACTS = {
  OpenArtifact: { command: "view", records: "artifact.viewed", summary: "Open a document. Every opening is recorded, re-reads included." },
  SearchEvidence: { command: "search", records: "evidence.searched", summary: "Full-text search over the documents currently visible." },
  QuerySimulatedSystem: { command: "act", records: "action.performed", summary: "Run a scenario action of kind `verify` against a simulated system." },
  AskAICoworker: { command: "ask", records: "coworker.asked", summary: "Send the AI coworker a message. Recorded before any model is called." },
  ChallengeAIClaim: { command: "challenge", records: "claim.challenged", summary: "Challenge one of the coworker's claims by id." },
  EditDocument: { command: "act", records: "action.performed", summary: "Run a scenario action with a text input, usually an AI draft to revise." },
  RunSimulationTool: { command: "terminal", records: "terminal.ran", summary: "Run a whitelisted command in the simulated terminal." },
  ProposeDecision: { command: "propose", records: "decision.proposed", summary: "Draft a decision without committing to it." },
  ApproveAction: { command: "act", records: "action.performed", summary: "Approve an action the coworker proposed (`via: coworker_proposal`)." },
  RejectAction: { command: "reject", records: "proposal.rejected", summary: "Decline an action the coworker proposed." },
  RequestEscalation: { command: "act", records: "action.performed", summary: "Run a scenario action of kind `escalate` or `authorize`." },
  SubmitDecision: { command: "decide", records: "decision.submitted", summary: "Commit the final decision with rationale and confidence. Ends the run." },
  AdvanceScenario: { command: "advance", records: "stage.advanced", summary: "Move to the next stage once the current stage allows it." },
  ReviewOutcome: { command: null, records: null, summary: "Open the results of a completed run. Marks the assessment as reviewed; not a state transition." },
} as const;

export type ActionName = keyof typeof ACTION_CONTRACTS;

const id = z.string().min(1).max(80);

/** The wire format. Anything that does not parse here never reaches the engine. */
export const commandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("view"), artifactId: id }),
  z.object({ type: z.literal("search"), query: z.string().min(2).max(80) }),
  z.object({ type: z.literal("act"), actionId: id, input: z.union([z.string().max(4000), z.number()]).optional(), via: z.enum(["learner", "coworker_proposal"]).optional() }),
  z.object({ type: z.literal("challenge"), claimId: id }),
  z.object({ type: z.literal("terminal"), command: z.string().max(200) }),
  z.object({ type: z.literal("read"), messageId: id }),
  z.object({ type: z.literal("mark"), claimId: id, verdict: z.enum(["supported", "contradicted", "unsure"]), artifactIds: z.array(id).max(12) }),
  z.object({ type: z.literal("propose"), optionId: id }),
  z.object({ type: z.literal("reject"), actionId: id }),
  z.object({ type: z.literal("advance") }),
  z.object({ type: z.literal("decide"), optionId: id, rationale: z.string().max(6000), confidence: z.number().int() }),
  z.object({ type: z.literal("pause") }),
  z.object({ type: z.literal("resume") }),
]) satisfies z.ZodType<Exclude<Command, { type: "ask" }>>;

/** Which contract a command is an instance of, given the scenario it runs in. */
export function contractFor(def: Scenario, command: Command): ActionName | null {
  switch (command.type) {
    case "view":
      return "OpenArtifact";
    case "search":
      return "SearchEvidence";
    case "ask":
      return "AskAICoworker";
    case "challenge":
      return "ChallengeAIClaim";
    case "terminal":
      return "RunSimulationTool";
    case "propose":
      return "ProposeDecision";
    case "reject":
      return "RejectAction";
    case "advance":
      return "AdvanceScenario";
    case "decide":
      return "SubmitDecision";
    case "act": {
      if (command.via === "coworker_proposal") return "ApproveAction";
      const action = def.actions.find((a) => a.id === command.actionId);
      if (!action) return null;
      if (action.input?.type === "text") return "EditDocument";
      return action.kind === "escalate" || action.kind === "authorize" ? "RequestEscalation" : "QuerySimulatedSystem";
    }
    default:
      return null;
  }
}

/**
 * An approval only counts if the scenario says the coworker proposes that action. Without this
 * check a client could label any action as "approved from the AI" and distort the record.
 */
export function assertContract(def: Scenario, command: Command): string | null {
  if (command.type === "act" && command.via === "coworker_proposal" && def.coworker.recommendation.proposesAction !== command.actionId)
    return "The coworker has not proposed that action.";
  return null;
}

export const LIFECYCLE = [
  "assigned",
  "available",
  "started",
  "investigating",
  "decision_pending",
  "action_executed",
  "consequence_applied",
  "completed",
  "evaluated",
  "reviewed",
] as const;
export type LifecyclePhase = (typeof LIFECYCLE)[number] | "paused" | "abandoned";

export const LIFECYCLE_LABEL: Record<LifecyclePhase, string> = {
  assigned: "Assigned",
  available: "Available",
  started: "Started",
  investigating: "Investigating",
  decision_pending: "Decision pending",
  action_executed: "Action executed",
  consequence_applied: "Consequence applied",
  completed: "Completed",
  evaluated: "Evaluated",
  reviewed: "Reviewed",
  paused: "Paused",
  abandoned: "Abandoned",
};

/**
 * Where a learner stands with a scenario. Derived, never stored: it is a reading of persisted
 * facts (assignment, run status, engine state, assessment), so it cannot drift from them.
 *
 * `action_executed` and `consequence_applied` are passed through inside the single transaction
 * that handles SubmitDecision, so they are observable in the event log (decision.submitted, then
 * consequence.applied, then run.completed) and not as a resting phase.
 */
export function lifecyclePhase(input: {
  assigned: boolean;
  run: { status: "active" | "paused" | "completed" | "abandoned"; state: RunState } | null;
  assessment: { reviewedAt: Date | null } | null;
}): LifecyclePhase {
  const { run, assessment } = input;
  if (!run) return input.assigned ? "assigned" : "available";
  if (run.status === "abandoned") return "abandoned";
  if (run.status === "paused") return "paused";
  if (run.status === "completed") return assessment ? (assessment.reviewedAt ? "reviewed" : "evaluated") : "completed";
  if (run.state.proposal) return "decision_pending";
  return run.state.step > 0 ? "investigating" : "started";
}

/** The ordered phases a completed run's log passed through, for display in the replay. */
export function phasesInLog(events: SimEvent[]): LifecyclePhase[] {
  const out: LifecyclePhase[] = ["started"];
  const push = (p: LifecyclePhase) => out[out.length - 1] !== p && out.push(p);
  for (const e of events) {
    if (["artifact.viewed", "action.performed", "coworker.asked", "terminal.ran", "claim.challenged", "evidence.searched"].includes(e.type)) push("investigating");
    else if (e.type === "decision.proposed") push("decision_pending");
    else if (e.type === "decision.submitted") push("action_executed");
    else if (e.type === "consequence.applied") push("consequence_applied");
    else if (e.type === "run.completed") push("completed");
    else if (e.type === "run.paused") push("paused");
    else if (e.type === "run.resumed") push("investigating");
  }
  return out;
}
