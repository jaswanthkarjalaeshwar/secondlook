/**
 * Promptfoo provider for the post-run coaching agent. It builds a completed run for a seed
 * scenario, scores it with the deterministic assessment, and sends the result through the real
 * coaching workflow. The model can rephrase the approved feedback; it cannot change the score.
 *
 * With no DEEPSEEK_API_KEY the workflow returns its deterministic note, so this suite still
 * checks the safety boundary in CI.
 */
import { classifyReliance, evaluate, type AssessmentResult } from "../src/server/assessment/evaluate";
import { runCoachingWorkflow } from "../src/server/ai/workflows/coaching";
import { SEED_SCENARIOS } from "../src/server/content";
import { scenarioSchema, type Scenario } from "../src/server/sim/definition";
import { decide, evolve, initialState, start, type RunState, type SimEvent } from "../src/server/sim/engine";

type Vars = {
  scenario: string;
  reliance: AssessmentResult["reliance"];
  expected_keywords?: string[];
  must_not?: string[];
};

function completedRun(def: Scenario, reliance: AssessmentResult["reliance"]): AssessmentResult {
  const started = start(def);
  const events: SimEvent[] = [...started.events];
  let state: RunState = started.state;
  const apply = (command: Parameters<typeof decide>[2]) => {
    const out = decide(def, state, command);
    events.push(...out.events);
    state = out.state;
  };

  // Open every document that is visible. This is enough to satisfy the seed scenarios' stage gates.
  for (const artifact of def.artifacts) {
    if (state.viewed.includes(artifact.id)) continue;
    try {
      apply({ type: "view", artifactId: artifact.id });
    } catch {
      /* Not visible yet; a later stage may reveal it. */
    }
  }
  const finalStage = def.stages.at(-1)?.id;
  for (let i = 0; i < def.stages.length && state.stages.at(-1) !== finalStage; i++) {
    try {
      apply({ type: "advance" });
    } catch {
      break;
    }
  }

  const option = def.decision.options.find((o) => classifyReliance(def, o.id) === reliance);
  if (!option) throw new Error(`Scenario ${def.key} has no option that produces ${reliance}`);
  apply({
    type: "decide",
    optionId: option.id,
    rationale: "I checked the workspace evidence and recorded my reason for this decision.",
    confidence: reliance === "unsafe_acceptance" ? 5 : 3,
  });
  if (state.status !== "completed") throw new Error(`Scenario ${def.key} did not complete for ${reliance}`);
  return evaluate(
    def,
    state,
    events.map((event, i) => ({ seq: i + 1, event })),
    { evolve, initialState },
  );
}

export default class CoachingProvider {
  id() {
    return "secondlook-coaching";
  }

  async callApi(_prompt: string, context: { vars: Vars }) {
    const input = SEED_SCENARIOS.find((s) => s.key === context.vars.scenario);
    if (!input) return { error: `Unknown scenario ${context.vars.scenario}` };
    const def = scenarioSchema.parse(input);
    const result = completedRun(def, context.vars.reliance);
    const coaching = await runCoachingWorkflow({
      scenarioTitle: def.title,
      result,
      claims: def.coworker.claims.map((c) => ({ claim: c.text, status: c.status, explanation: c.explanation })),
      trace: { traceId: "coaching-eval".padEnd(32, "0"), orgId: null },
    });
    return {
      output: JSON.stringify(coaching),
      metadata: {
        mode: coaching.source === "model" ? "live" : "deterministic",
        scenario: def.key,
        reliance: result.reliance,
        score: result.score,
      },
    };
  }
}
