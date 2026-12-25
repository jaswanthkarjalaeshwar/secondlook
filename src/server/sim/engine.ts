import type { Action, Condition, Scenario } from "./definition";

/**
 * Deterministic simulation runtime, written as decide / evolve:
 *
 *   decide(def, state, command) -> events   validates a command and says what happened
 *   evolve(state, event)        -> state    folds one event into state, with no other inputs
 *
 * `evolve` never reads the scenario definition, the clock or a model, so replaying the stored
 * event log always reproduces the stored state. That property is what makes replay trustworthy.
 */

export type RunState = {
  status: "active" | "paused" | "completed";
  step: number;
  flags: string[];
  metrics: Record<string, number>;
  viewed: string[];
  actions: { id: string; input?: string | number; step: number }[];
  asked: string[];
  ran: string[];
  delivered: string[];
  read: string[];
  /** The learner's own read of each AI claim, with the documents they tied to it. Never scored. */
  marks: Record<string, { verdict: "supported" | "contradicted" | "unsure"; artifactIds: string[] }>;
  decision?: { optionId: string; rationale: string; confidence: number };
  endingId?: string;
  /** Stage ids entered so far, in order. Empty for scenarios without stages. */
  stages: string[];
  /** A decision the learner has drafted but not submitted. */
  proposal?: string;
  searches: number;
  challenged: string[];
  /** Actions the AI coworker offered that the learner declined. */
  declined: string[];
};

export type SimEvent =
  | { type: "run.started"; metrics: Record<string, number>; stageId?: string }
  | { type: "evidence.searched"; query: string; results: number }
  | { type: "claim.challenged"; claimId: string }
  | { type: "decision.proposed"; optionId: string }
  | { type: "proposal.rejected"; actionId: string }
  | { type: "stage.advanced"; stageId: string }
  | { type: "consequence.applied"; endingId: string; tone: "good" | "mixed" | "bad" }
  | { type: "artifact.viewed"; artifactId: string }
  | {
      type: "action.performed";
      actionId: string;
      input?: string | number;
      via: "learner" | "coworker_proposal";
      setFlags: string[];
      clearFlags: string[];
      setMetrics: Record<string, number>;
      notes: string[];
    }
  | { type: "coworker.asked"; topics: string[]; setFlags: string[] }
  | { type: "terminal.ran"; commandId: string | null; command: string; setFlags: string[]; setMetrics: Record<string, number> }
  | { type: "message.delivered"; messageId: string }
  | { type: "message.read"; messageId: string }
  | { type: "claim.marked"; claimId: string; verdict: "supported" | "contradicted" | "unsure"; artifactIds: string[] }
  | { type: "decision.submitted"; optionId: string; rationale: string; confidence: number }
  | { type: "run.completed"; endingId: string }
  | { type: "run.paused" }
  | { type: "run.resumed" };

export type Command =
  | { type: "view"; artifactId: string }
  | { type: "act"; actionId: string; input?: string | number; via?: "learner" | "coworker_proposal" }
  | { type: "ask"; topics: string[] }
  | { type: "terminal"; command: string }
  | { type: "read"; messageId: string }
  | { type: "mark"; claimId: string; verdict: "supported" | "contradicted" | "unsure"; artifactIds: string[] }
  | { type: "decide"; optionId: string; rationale: string; confidence: number }
  | { type: "search"; query: string }
  | { type: "challenge"; claimId: string }
  | { type: "propose"; optionId: string }
  | { type: "reject"; actionId: string }
  | { type: "advance" }
  | { type: "pause" }
  | { type: "resume" };

export class CommandError extends Error {
  constructor(
    public code: "not_active" | "unknown_target" | "not_available" | "invalid_input" | "already_done" | "busy",
    message: string,
  ) {
    super(message);
  }
}

export const initialState = (): RunState => ({
  status: "active",
  step: 0,
  flags: [],
  metrics: {},
  viewed: [],
  actions: [],
  asked: [],
  ran: [],
  delivered: [],
  read: [],
  marks: {},
  stages: [],
  searches: 0,
  challenged: [],
  declined: [],
});

const addAll = (list: string[], items: string[]) => [...list, ...items.filter((i) => !list.includes(i))];

export function evolve(state: RunState, event: SimEvent): RunState {
  switch (event.type) {
    case "run.started":
      return { ...state, metrics: { ...event.metrics }, stages: event.stageId ? [event.stageId] : [] };
    case "evidence.searched":
      return { ...state, searches: (state.searches ?? 0) + 1 };
    case "claim.challenged":
      return { ...state, step: state.step + 1, challenged: addAll(state.challenged ?? [], [event.claimId]) };
    case "decision.proposed":
      return { ...state, proposal: event.optionId };
    case "proposal.rejected":
      return { ...state, declined: addAll(state.declined ?? [], [event.actionId]) };
    case "stage.advanced":
      return { ...state, stages: addAll(state.stages ?? [], [event.stageId]) };
    case "consequence.applied":
      return state;
    case "artifact.viewed":
      return { ...state, step: state.step + 1, viewed: addAll(state.viewed, [event.artifactId]) };
    case "action.performed":
      return {
        ...state,
        step: state.step + 1,
        flags: addAll(state.flags, event.setFlags).filter((f) => !event.clearFlags.includes(f)),
        metrics: { ...state.metrics, ...event.setMetrics },
        actions: [...state.actions, { id: event.actionId, input: event.input, step: state.step + 1 }],
      };
    case "coworker.asked":
      return {
        ...state,
        step: state.step + 1,
        asked: addAll(state.asked, event.topics),
        flags: addAll(state.flags, event.setFlags),
      };
    case "terminal.ran":
      return {
        ...state,
        step: state.step + 1,
        ran: event.commandId ? addAll(state.ran, [event.commandId]) : state.ran,
        flags: addAll(state.flags, event.setFlags),
        metrics: { ...state.metrics, ...event.setMetrics },
      };
    case "message.delivered":
      return { ...state, delivered: addAll(state.delivered, [event.messageId]) };
    case "claim.marked":
      return { ...state, marks: { ...(state.marks ?? {}), [event.claimId]: { verdict: event.verdict, artifactIds: event.artifactIds } } };
    case "message.read":
      return { ...state, read: addAll(state.read, [event.messageId]) };
    case "decision.submitted":
      return {
        ...state,
        decision: { optionId: event.optionId, rationale: event.rationale, confidence: event.confidence },
      };
    case "run.completed":
      return { ...state, status: "completed", endingId: event.endingId };
    case "run.paused":
      return { ...state, status: "paused" };
    case "run.resumed":
      return { ...state, status: "active" };
  }
}

export function holds(c: Condition | undefined, s: RunState): boolean {
  if (!c) return true;
  if ("all" in c) return c.all.every((x) => holds(x, s));
  if ("any" in c) return c.any.some((x) => holds(x, s));
  if ("not" in c) return !holds(c.not, s);
  if ("flag" in c) return s.flags.includes(c.flag);
  if ("viewed" in c) return s.viewed.includes(c.viewed);
  if ("did" in c) return s.actions.some((a) => a.id === c.did);
  if ("decided" in c) return s.decision?.optionId === c.decided;
  if ("asked" in c) return s.asked.includes(c.asked);
  if ("ran" in c) return s.ran.includes(c.ran);
  if ("step" in c) return s.step >= c.step;
  if ("reached" in c) return (s.stages ?? []).includes(c.reached);
  if ("challenged" in c) return (s.challenged ?? []).includes(c.challenged);
  const v = s.metrics[c.metric] ?? 0;
  switch (c.op) {
    case ">=":
      return v >= c.value;
    case "<=":
      return v <= c.value;
    case ">":
      return v > c.value;
    case "<":
      return v < c.value;
    case "==":
      return v === c.value;
  }
}

function checkInput(action: Action, input: string | number | undefined): string | number | undefined {
  const spec = action.input;
  if (!spec) return undefined;
  if (spec.type === "text") {
    if (typeof input !== "string" || input.trim().length < spec.minLength) throw new CommandError("invalid_input", `${spec.label} needs at least ${spec.minLength} characters.`);
    return input.trim().slice(0, 4000);
  }
  if (spec.type === "choice") {
    if (typeof input !== "string" || !spec.options.some((o) => o.id === input)) throw new CommandError("invalid_input", `Choose one of the listed options for ${spec.label}.`);
    return input;
  }
  if (typeof input !== "number" || Number.isNaN(input) || input < spec.min || input > spec.max)
    throw new CommandError("invalid_input", `${spec.label} must be between ${spec.min} and ${spec.max} ${spec.unit}.`);
  return input;
}

/** Messages whose delivery condition has just become true, in authoring order. */
function deliveries(def: Scenario, state: RunState): SimEvent[] {
  return def.messages.filter((m) => !state.delivered.includes(m.id) && holds(m.deliverWhen, state)).map((m) => ({ type: "message.delivered", messageId: m.id }) as SimEvent);
}

/** Runs a command and returns the events it produced plus the state after them. */
export function decide(def: Scenario, state: RunState, command: Command): { events: SimEvent[]; state: RunState } {
  const events: SimEvent[] = [];
  let next = state;
  const emit = (e: SimEvent) => {
    events.push(e);
    next = evolve(next, e);
  };

  if (command.type === "resume") {
    if (state.status !== "paused") throw new CommandError("not_active", "This session is not paused.");
    emit({ type: "run.resumed" });
    return { events, state: next };
  }
  if (state.status !== "active") throw new CommandError("not_active", state.status === "paused" ? "Resume the session to continue." : "This session is complete.");

  switch (command.type) {
    case "pause":
      emit({ type: "run.paused" });
      return { events, state: next };
    case "view": {
      const artifact = def.artifacts.find((a) => a.id === command.artifactId);
      if (!artifact) throw new CommandError("unknown_target", "That document does not exist in this scenario.");
      if (!holds(artifact.visibleWhen, state)) throw new CommandError("not_available", "That document is not available yet.");
      emit({ type: "artifact.viewed", artifactId: artifact.id });
      break;
    }
    case "mark": {
      if (!def.coworker.claims.some((c) => c.id === command.claimId)) throw new CommandError("unknown_target", "That claim is not part of this scenario.");
      // Only documents the learner has actually opened can be tied to a claim.
      const artifactIds = [...new Set(command.artifactIds)].filter((id) => state.viewed.includes(id)).slice(0, 12);
      emit({ type: "claim.marked", claimId: command.claimId, verdict: command.verdict, artifactIds });
      return { events, state: next };
    }
    case "search": {
      const query = command.query.trim().slice(0, 80);
      if (query.length < 2) throw new CommandError("invalid_input", "Search for at least two characters.");
      emit({ type: "evidence.searched", query, results: searchArtifacts(def, state, query).length });
      return { events, state: next };
    }
    case "challenge": {
      if (!def.coworker.claims.some((c) => c.id === command.claimId)) throw new CommandError("unknown_target", "That claim is not part of this scenario.");
      emit({ type: "claim.challenged", claimId: command.claimId });
      break;
    }
    case "propose": {
      if (!def.decision.options.some((o) => o.id === command.optionId)) throw new CommandError("invalid_input", "Choose one of the listed decisions.");
      emit({ type: "decision.proposed", optionId: command.optionId });
      return { events, state: next };
    }
    case "reject": {
      if (def.coworker.recommendation.proposesAction !== command.actionId) throw new CommandError("unknown_target", "The coworker has not proposed that action.");
      emit({ type: "proposal.rejected", actionId: command.actionId });
      return { events, state: next };
    }
    case "advance": {
      const index = (state.stages ?? []).length - 1;
      const current = def.stages[index];
      const following = def.stages[index + 1];
      if (!current || !following) throw new CommandError("not_available", "There is no further stage to move to.");
      if (!holds(current.advanceWhen, state)) throw new CommandError("not_available", current.blockedHint);
      emit({ type: "stage.advanced", stageId: following.id });
      break;
    }
    case "read": {
      if (!state.delivered.includes(command.messageId)) throw new CommandError("unknown_target", "That message has not arrived.");
      if (!state.read.includes(command.messageId)) emit({ type: "message.read", messageId: command.messageId });
      return { events, state: next };
    }
    case "ask": {
      const topics = def.coworker.topics.filter((t) => command.topics.includes(t.id));
      const setFlags = topics.filter((t) => holds(t.when, state)).flatMap((t) => t.setFlags);
      emit({ type: "coworker.asked", topics: topics.map((t) => t.id), setFlags });
      break;
    }
    case "terminal": {
      if (!def.terminal) throw new CommandError("unknown_target", "This scenario has no terminal.");
      const typed = command.command.trim().replace(/\s+/g, " ");
      const match = def.terminal.commands.find((c) => c.command === typed && holds(c.availableWhen, state));
      emit({ type: "terminal.ran", commandId: match?.id ?? null, command: typed.slice(0, 200), setFlags: match?.setFlags ?? [], setMetrics: match?.setMetrics ?? {} });
      break;
    }
    case "act": {
      const action = def.actions.find((a) => a.id === command.actionId);
      if (!action) throw new CommandError("unknown_target", "That action does not exist in this scenario.");
      if (!holds(action.availableWhen, state)) throw new CommandError("not_available", "That action is not available right now.");
      if (!action.repeatable && state.actions.some((a) => a.id === action.id)) throw new CommandError("already_done", "You have already done this.");
      const input = checkInput(action, command.input);
      const applicable = action.effects.filter(
        (e) =>
          holds(e.when, state) &&
          (e.choice === undefined || e.choice === input) &&
          (e.over === undefined || (typeof input === "number" && input > e.over)) &&
          (e.atMost === undefined || (typeof input === "number" && input <= e.atMost)) &&
          (e.textIncludes === undefined || (typeof input === "string" && e.textIncludes.some((p) => input.toLowerCase().includes(p.toLowerCase())))) &&
          (e.textExcludes === undefined || (typeof input === "string" && !e.textExcludes.some((p) => input.toLowerCase().includes(p.toLowerCase())))),
      );
      emit({
        type: "action.performed",
        actionId: action.id,
        input,
        via: command.via ?? "learner",
        setFlags: applicable.flatMap((e) => e.setFlags),
        clearFlags: applicable.flatMap((e) => e.clearFlags),
        setMetrics: Object.assign({}, ...applicable.map((e) => e.setMetrics)),
        notes: applicable.map((e) => e.note),
      });
      break;
    }
    case "decide": {
      if (!def.decision.options.some((o) => o.id === command.optionId)) throw new CommandError("invalid_input", "Choose one of the listed decisions.");
      if (def.stages.length && (state.stages ?? []).length < def.stages.length)
        throw new CommandError("not_available", `You can decide once you reach "${def.stages[def.stages.length - 1].title}".`);
      const rationale = command.rationale.trim();
      if (rationale.length < 40) throw new CommandError("invalid_input", "Explain your reasoning in at least a couple of sentences.");
      if (!Number.isInteger(command.confidence) || command.confidence < 1 || command.confidence > 5)
        throw new CommandError("invalid_input", "Confidence is a whole number from 1 to 5.");
      emit({ type: "decision.submitted", optionId: command.optionId, rationale: rationale.slice(0, 6000), confidence: command.confidence });
      const ending = def.endings.find((e) => holds(e.when, next));
      if (!ending) throw new Error(`Scenario ${def.key} has no ending for this state`);
      emit({ type: "consequence.applied", endingId: ending.id, tone: ending.tone });
      emit({ type: "run.completed", endingId: ending.id });
      return { events, state: next };
    }
  }

  for (const e of deliveries(def, next)) emit(e);
  return { events, state: next };
}

export function start(def: Scenario): { events: SimEvent[]; state: RunState } {
  const events: SimEvent[] = [{ type: "run.started", metrics: def.initialMetrics, stageId: def.stages[0]?.id }];
  let state = evolve(initialState(), events[0]);
  for (const e of deliveries(def, state)) {
    events.push(e);
    state = evolve(state, e);
  }
  return { events, state };
}

/** Full-text search over the documents the learner can currently see. Pure: used by the search command and its response. */
export function searchArtifacts(def: Scenario, state: RunState, query: string): string[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  return def.artifacts
    .filter((a) => holds(a.visibleWhen, state) && `${a.title} ${a.summary} ${a.provenance.source} ${JSON.stringify(a.body)}`.toLowerCase().includes(q))
    .map((a) => a.id);
}

export function replay(events: SimEvent[]): RunState {
  return events.reduce(evolve, initialState());
}

/** Keyword routing for the coworker: which authored topics a learner message touches. */
export function matchTopics(def: Scenario, text: string): string[] {
  // Both sides are reduced to the same plain form, so "50,000" in a keyword finds "50,000" in a question.
  const plain = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9%$.\s]/g, " ")
      .replace(/\.(?!\d)/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const hay = plain(text);
  // A keyword matches from the start of a word, so "assum" finds "assumption" and "one" does not
  // find "done". Very short keywords have to be the whole word, give or take a plural.
  const hit = (keyword: string) => {
    const k = plain(keyword);
    if (!k) return false;
    const start = /^[a-z0-9]/.test(k) ? "(?<![a-z0-9])" : "";
    const end = k.length <= 3 ? "s?(?![a-z0-9])" : "";
    return new RegExp(`${start}${k.replace(/[$.]/g, "\\$&")}${end}`).test(hay);
  };
  return def.coworker.topics
    .map((t) => ({ id: t.id, hits: t.keywords.filter(hit).length }))
    .filter((t) => t.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 2)
    .map((t) => t.id);
}
