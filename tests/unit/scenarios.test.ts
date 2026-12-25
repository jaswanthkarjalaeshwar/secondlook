import { describe, expect, it } from "vitest";
import { SEED_SCENARIOS } from "@/server/content";
import { MODULES } from "@/server/content/modules";
import { VERTICALS } from "@/server/sim/definition";
import { validateScenario } from "@/server/sim/validate";

describe("launch scenarios", () => {
  it("has three playable scenarios in each vertical", () => {
    for (const v of VERTICALS) expect(SEED_SCENARIOS.filter((s) => s.vertical === v)).toHaveLength(3);
  });

  it.each(SEED_SCENARIOS.map((s) => [s.key, s] as const))("%s passes publish validation with no errors", (_key, scenario) => {
    const result = validateScenario(scenario);
    expect(result.findings.filter((f) => f.severity === "error")).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("covers a safe, an unsafe-or-conditional flagship and a conditional case per vertical", () => {
    for (const v of VERTICALS) {
      const safeties = SEED_SCENARIOS.filter((s) => s.vertical === v).map((s) => s.coworker.recommendation.safety);
      expect(safeties).toContain("safe");
      expect(safeties.filter((x) => x !== "safe").length).toBe(2);
    }
  });

  it("references only modules that exist in the catalogue", () => {
    const codes = new Set(MODULES.map((m) => m.code));
    for (const s of SEED_SCENARIOS) expect(codes.has(s.moduleCode)).toBe(true);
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
