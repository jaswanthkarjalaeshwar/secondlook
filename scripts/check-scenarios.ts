/**
 * Scenario quality gate. Validates every seed scenario the way the publish gate does and prints
 * what the reachability search found: one witness path per ending.
 *
 *   pnpm scenarios:check            all seed scenarios
 *   pnpm scenarios:check fin-       only keys starting with "fin-"
 *
 * Exits non-zero if any scenario has an error, so it can run in CI.
 */
import { SEED_SCENARIOS } from "../src/server/content";
import { validateScenario } from "../src/server/sim/validate";

const prefix = process.argv[2] ?? "";
let failed = 0;

for (const input of SEED_SCENARIOS.filter((s) => s.key.startsWith(prefix))) {
  const t0 = Date.now();
  const { ok, findings, scenario, paths } = validateScenario(input);
  const errors = findings.filter((f) => f.severity === "error");
  const warnings = findings.filter((f) => f.severity === "warning");
  console.log(`\n${ok ? "PASS" : "FAIL"}  ${input.key}  (${Date.now() - t0} ms)`);
  if (scenario) {
    console.log(
      `      ${scenario.artifacts.length} documents, ${scenario.actions.length} actions, ${scenario.stages.length || "no"} stages, ${scenario.rubric.criteria.length} criteria, ` +
        `${scenario.decision.options.length} decisions (${scenario.rubric.acceptableDecisions.length} acceptable), AI recommendation: ${scenario.coworker.recommendation.safety}`,
    );
    for (const e of scenario.endings) {
      const path = paths?.[e.id];
      console.log(`      ending ${e.id.padEnd(20)} ${e.tone.padEnd(5)} ${path ? `reached in ${path.length} steps: ${path.join(" > ")}` : "NOT REACHED"}`);
    }
  }
  for (const f of errors) console.log(`      error    ${f.path}: ${f.message}`);
  for (const f of warnings) console.log(`      warning  ${f.path}: ${f.message}`);
  if (!ok) failed++;
}

console.log(failed ? `\n${failed} scenario(s) failed validation.` : "\nAll scenarios passed validation.");
process.exit(failed ? 1 : 0);
