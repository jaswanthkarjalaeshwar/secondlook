import { VERTICAL_APPS, VERTICAL_META, type Artifact, type Scenario } from "./definition";
import { holds, type RunState } from "./engine";

/**
 * What a learner's browser is allowed to receive during a run.
 *
 * This projection is the boundary that keeps hidden assessment material off the client: claim
 * verdicts, rubric criteria, endings, effect rules and delivery conditions never pass through it.
 * Artifact bodies are sent only for documents the learner has opened.
 */
export type LearnerView = {
  key: string;
  title: string;
  tagline: string;
  vertical: Scenario["vertical"];
  studio: string;
  learnerRole: string;
  objective: string;
  brief: string;
  estimatedMinutes: number;
  difficulty: Scenario["difficulty"];
  apps: { key: string; label: string }[];
  characters: Scenario["characters"];
  coworker: { name: string; role: string; opening: string; openingCites: string[]; proposal: { actionId: string; label: string } | null };
  /** The AI's claims as text, with the learner's own marks. Verdicts and evidence stay on the server. */
  claims: { id: string; text: string; mark: { verdict: "supported" | "contradicted" | "unsure"; artifactIds: string[] } | null }[];
  artifacts: { id: string; app: string; kind: Artifact["kind"]; title: string; summary: string; provenance: Artifact["provenance"]; viewed: boolean }[];
  actions: {
    id: string;
    app: string;
    label: string;
    description: string;
    kind: Scenario["actions"][number]["kind"];
    input: Scenario["actions"][number]["input"];
    done: boolean;
    repeatable: boolean;
  }[];
  messages: { id: string; channel: "inbox" | "team"; from: string; fromTitle: string; subject?: string; text: string; read: boolean }[];
  terminal: { host: string; commands: { command: string; description: string }[] } | null;
  metrics: { key: string; label: string; unit: string; value: number; goodWhen: "low" | "high" }[];
  decision: { prompt: string; rationalePrompt: string; options: { id: string; label: string; description: string }[] };
  state: { status: RunState["status"]; step: number; viewedCount: number };
  /** Stages, with which have been entered. `canAdvance` says whether the current one may be left now. */
  stages: { id: string; title: string; goal: string; reached: boolean; current: boolean }[];
  canAdvance: boolean;
  advanceHint: string | null;
  /** True once the final decision may be submitted (always, for scenarios without stages). */
  canDecide: boolean;
  proposal: string | null;
  declinedProposal: boolean;
};

export function toLearnerView(def: Scenario, state: RunState): LearnerView {
  const reachedStages = state.stages ?? [];
  const stageIndex = Math.max(0, reachedStages.length - 1);
  const who = (id: string) => def.characters.find((c) => c.id === id);
  const proposed = def.coworker.recommendation.proposesAction;
  const proposedAction = proposed ? def.actions.find((a) => a.id === proposed) : undefined;
  return {
    key: def.key,
    title: def.title,
    tagline: def.tagline,
    vertical: def.vertical,
    studio: VERTICAL_META[def.vertical].studio,
    learnerRole: def.learnerRole,
    objective: def.objective,
    brief: def.brief,
    estimatedMinutes: def.estimatedMinutes,
    difficulty: def.difficulty,
    apps: VERTICAL_APPS[def.vertical],
    characters: def.characters,
    coworker: {
      name: def.coworker.name,
      role: def.coworker.role,
      opening: def.coworker.opening,
      openingCites: def.coworker.openingCites,
      proposal: proposedAction && !proposedAction.input ? { actionId: proposedAction.id, label: proposedAction.label } : null,
    },
    claims: def.coworker.claims.map((c) => ({ id: c.id, text: c.text, mark: state.marks?.[c.id] ?? null })),
    artifacts: def.artifacts
      .filter((a) => holds(a.visibleWhen, state))
      .map((a) => ({
        id: a.id,
        app: a.app,
        kind: a.kind,
        title: a.title,
        summary: a.summary,
        provenance: a.provenance,
        viewed: state.viewed.includes(a.id),
      })),
    actions: def.actions
      .filter((a) => holds(a.availableWhen, state))
      .map((a) => ({
        id: a.id,
        app: a.app,
        label: a.label,
        description: a.description,
        kind: a.kind,
        input: a.input,
        done: state.actions.some((x) => x.id === a.id),
        repeatable: a.repeatable,
      })),
    messages: def.messages
      .filter((m) => state.delivered.includes(m.id))
      .map((m) => ({
        id: m.id,
        channel: m.channel,
        from: who(m.from)?.name ?? m.from,
        fromTitle: who(m.from)?.title ?? "",
        subject: m.subject,
        text: m.text,
        read: state.read.includes(m.id),
      })),
    terminal: def.terminal
      ? {
          host: def.terminal.host,
          commands: def.terminal.commands.filter((c) => holds(c.availableWhen, state)).map((c) => ({ command: c.command, description: c.description })),
        }
      : null,
    metrics: Object.entries(def.metricLabels).map(([key, m]) => ({ key, ...m, value: state.metrics[key] ?? 0 })),
    decision: {
      prompt: def.decision.prompt,
      rationalePrompt: def.decision.rationalePrompt,
      options: def.decision.options.map(({ id, label, description }) => ({ id, label, description })),
    },
    state: { status: state.status, step: state.step, viewedCount: state.viewed.length },
    stages: def.stages.map((s, i) => ({ id: s.id, title: s.title, goal: s.goal, reached: reachedStages.includes(s.id), current: i === stageIndex })),
    canAdvance: !!def.stages[stageIndex + 1] && holds(def.stages[stageIndex]?.advanceWhen, state),
    advanceHint: def.stages[stageIndex + 1] && !holds(def.stages[stageIndex]?.advanceWhen, state) ? def.stages[stageIndex].blockedHint : null,
    canDecide: def.stages.length === 0 || reachedStages.length >= def.stages.length,
    proposal: state.proposal ?? null,
    declinedProposal: !!proposed && (state.declined ?? []).includes(proposed),
  };
}

/** Full artifact, served only through the `view` command so every read is recorded. */
export function artifactFor(def: Scenario, state: RunState, id: string): Artifact | null {
  const a = def.artifacts.find((x) => x.id === id);
  return a && holds(a.visibleWhen, state) ? a : null;
}
