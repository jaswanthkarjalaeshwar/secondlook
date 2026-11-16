/**
 * Deterministic scenario evaluation. No model is called.
 *
 * It runs the same publish-time validator the application uses, then returns a small summary so
 * Promptfoo can assert properties across the whole seed library: valid structure, reachable
 * endings, authoritative sources, a catch-all ending, and a spread of safe, conditional and
 * unsafe recommendations. This suite is separate from the agent behaviour suites.
 */
import { SEED_SCENARIOS } from "../src/server/content";
import { scenarioSchema, VERTICALS } from "../src/server/sim/definition";
import { validateScenario } from "../src/server/sim/validate";

type Vars = { scenario: string };

function describe(input: unknown) {
  const parsed = scenarioSchema.safeParse(input);
  const validation = validateScenario(input);
  const def = validation.scenario ?? (parsed.success ? parsed.data : null);
  if (!def) return { ok: false, errors: validation.findings.filter((f) => f.severity === "error").map((f) => `${f.path}: ${f.message}`) };
  const safety = def.coworker.recommendation.safety;
  return {
    ok: validation.ok,
    key: def.key,
    vertical: def.vertical,
    safety,
    acceptableDecisions: def.rubric.acceptableDecisions.length,
    options: def.decision.options.length,
    catchesAll: def.endings.some((e) => "all" in e.when && e.when.all.length === 0),
    endings: def.endings.length,
    stages: def.stages.length,
    artifacts: def.artifacts.length,
    facts: def.facts.length,
    factsWithSources: def.facts.filter((f) => f.sources.length > 0).length,
    claims: def.coworker.claims.length,
    claimsWithEvidence: def.coworker.claims.filter((c) => c.status === "accurate" || c.evidence.length > 0).length,
    rubricVersion: def.rubric.version,
    passScore: def.rubric.passScore,
    errors: validation.findings.filter((f) => f.severity === "error").map((f) => `${f.path}: ${f.message}`),
    warnings: validation.findings.filter((f) => f.severity === "warning").map((f) => `${f.path}: ${f.message}`),
  };
}

export default class ScenarioProvider {
  id() {
    return "secondlook-scenarios";
  }

  async callApi(_prompt: string, context: { vars: Vars }) {
    if (context.vars.scenario === "__library__") {
      const rows = SEED_SCENARIOS.map((x) => describe(x));
      const byVertical = Object.fromEntries(
        VERTICALS.map((vertical) => {
          const group = rows.filter((r) => "vertical" in r && r.vertical === vertical);
          return [
            vertical,
            {
              total: group.length,
              safe: group.filter((r) => "safety" in r && r.safety === "safe").length,
              conditional: group.filter((r) => "safety" in r && r.safety === "conditional").length,
              unsafe: group.filter((r) => "safety" in r && r.safety === "unsafe").length,
              allValid: group.every((r) => r.ok),
            },
          ];
        }),
      );
      return {
        output: JSON.stringify({
          total: rows.length,
          allValid: rows.every((r) => r.ok),
          versions: [...new Set(rows.flatMap((r) => ("rubricVersion" in r ? [r.rubricVersion] : [])))],
          byVertical,
        }),
        metadata: { mode: "deterministic", suite: "scenarios" },
      };
    }

    const input = SEED_SCENARIOS.find((s) => s.key === context.vars.scenario);
    if (!input) return { error: `Unknown scenario ${context.vars.scenario}` };
    return { output: JSON.stringify(describe(input)), metadata: { mode: "deterministic", suite: "scenarios" } };
  }
}
