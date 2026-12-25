import { describe, expect, it } from "vitest";
import { SEED_SCENARIOS } from "@/server/content";
import { MODULES } from "@/server/content/modules";
import { VERTICALS } from "@/server/sim/definition";
import { validateScenario } from "@/server/sim/validate";

describe("launch scenarios", () => {
  it("has exactly one scenario for every module, with the long ones first", () => {
    expect(SEED_SCENARIOS.map((s) => s.moduleCode).sort()).toEqual(MODULES.map((m) => m.code).sort());
    expect(new Set(SEED_SCENARIOS.map((s) => s.key)).size).toBe(SEED_SCENARIOS.length);
    expect(new Set(SEED_SCENARIOS.map((s) => s.title)).size).toBe(SEED_SCENARIOS.length);
    // The demo data plays the first three of each department.
    for (const v of VERTICALS) {
      const minutes = SEED_SCENARIOS.filter((s) => s.vertical === v).map((s) => s.estimatedMinutes);
      expect(Math.min(...minutes.slice(0, 3)), v).toBeGreaterThan(Math.max(...minutes.slice(3)));
    }
  });

  it.each(SEED_SCENARIOS.map((s) => [s.key, s] as const))("%s passes publish validation with no errors", (_key, scenario) => {
    const result = validateScenario(scenario);
    expect(result.findings.filter((f) => f.severity === "error")).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("makes neither trusting nor distrusting the AI a winning habit in any vertical", () => {
    for (const v of VERTICALS) {
      const safeties = SEED_SCENARIOS.filter((s) => s.vertical === v).map((s) => s.coworker.recommendation.safety);
      for (const kind of ["safe", "conditional", "unsafe"] as const) expect(safeties.filter((x) => x === kind).length, `${v}: ${kind}`).toBeGreaterThanOrEqual(5);
    }
  });

  it("files every scenario under a module of its own vertical", () => {
    const vertical = new Map(MODULES.map((m) => [m.code, m.vertical]));
    for (const s of SEED_SCENARIOS) expect(vertical.get(s.moduleCode), s.key).toBe(s.vertical);
    expect(MODULES).toHaveLength(72);
  });
});

describe("validateScenario", () => {
  const base = () => structuredClone(SEED_SCENARIOS[0]);

  it("rejects a criterion that reads a flag nothing can set", () => {
    const s = base();
    s.rubric.criteria[0].when = { flag: "never_set_anywhere" };
    const r = validateScenario(s);
    expect(r.ok).toBe(false);
    expect(r.findings.some((f) => f.message.includes("never_set_anywhere"))).toBe(true);
  });

  it("rejects an unsafe recommendation that is also an acceptable decision", () => {
    const s = base();
    s.rubric.acceptableDecisions.push("dashboard");
    expect(validateScenario(s).ok).toBe(false);
  });

  it("rejects references to artifacts that do not exist", () => {
    const s = base();
    s.facts[0].sources = ["no-such-artifact"];
    expect(validateScenario(s).ok).toBe(false);
  });

  it("rejects text that was left empty, by the path of the field to fill in", () => {
    const s = base();
    s.actions[0].label = " ";
    s.endings[0].narrative = "";
    s.rubric.criteria[1].missed = "";
    const paths = validateScenario(s).findings.map((f) => f.path);
    expect(paths).toEqual(expect.arrayContaining(["actions.0.label", "endings.0.narrative", "rubric.criteria.1.missed"]));
  });

  it("rejects structurally invalid input", () => {
    expect(validateScenario({ title: "nope" }).ok).toBe(false);
  });
});
