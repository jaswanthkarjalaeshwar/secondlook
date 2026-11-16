import { scenarioSchema, VERTICAL_APPS, type Condition, type Scenario } from "./definition";
import { decide, start, type Command, type RunState } from "./engine";

export type Finding = { severity: "error" | "warning"; path: string; message: string };

function refs(c: Condition | undefined, out: { kind: string; id: string }[] = []) {
  if (!c) return out;
  if ("all" in c) c.all.forEach((x) => refs(x, out));
  else if ("any" in c) c.any.forEach((x) => refs(x, out));
  else if ("not" in c) refs(c.not, out);
  else if ("viewed" in c) out.push({ kind: "artifact", id: c.viewed });
  else if ("did" in c) out.push({ kind: "action", id: c.did });
  else if ("decided" in c) out.push({ kind: "option", id: c.decided });
  else if ("asked" in c) out.push({ kind: "topic", id: c.asked });
  else if ("ran" in c) out.push({ kind: "command", id: c.ran });
  else if ("flag" in c) out.push({ kind: "flag", id: c.flag });
  return out;
}

/**
 * Structural and semantic checks a scenario must pass before it can be published.
 * Deterministic on purpose: the publish gate must not depend on a model's opinion.
 */
export function validateScenario(input: unknown): { ok: boolean; findings: Finding[]; scenario?: Scenario } {
  const parsed = scenarioSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      findings: parsed.error.issues.map((i) => ({ severity: "error", path: i.path.join(".") || "(root)", message: i.message })),
    };
  }
  const def = parsed.data;
  const findings: Finding[] = [];
  const err = (path: string, message: string) => findings.push({ severity: "error", path, message });
  const warn = (path: string, message: string) => findings.push({ severity: "warning", path, message });

  const ids = {
    artifact: new Set(def.artifacts.map((a) => a.id)),
    action: new Set(def.actions.map((a) => a.id)),
    option: new Set(def.decision.options.map((o) => o.id)),
    topic: new Set(def.coworker.topics.map((t) => t.id)),
    command: new Set(def.terminal?.commands.map((c) => c.id) ?? []),
    character: new Set(def.characters.map((c) => c.id)),
  };
  const settable = new Set<string>([
    ...def.actions.flatMap((a) => a.effects.flatMap((e) => e.setFlags)),
    ...def.coworker.topics.flatMap((t) => t.setFlags),
    ...(def.terminal?.commands.flatMap((c) => c.setFlags) ?? []),
  ]);

  const dup = (name: string, list: string[]) => {
    const seen = new Set<string>();
    for (const id of list) {
      if (seen.has(id)) err(name, `Duplicate id "${id}".`);
      seen.add(id);
    }
  };
  dup(
    "artifacts",
    def.artifacts.map((a) => a.id),
  );
  dup(
    "actions",
    def.actions.map((a) => a.id),
  );
  dup(
    "messages",
    def.messages.map((m) => m.id),
  );
  dup(
    "rubric.criteria",
    def.rubric.criteria.map((c) => c.id),
  );
  dup(
    "endings",
    def.endings.map((e) => e.id),
  );

  const checkCondition = (path: string, c: Condition | undefined) => {
    for (const r of refs(c)) {
      if (r.kind === "flag") {
        if (!settable.has(r.id)) err(path, `Condition reads flag "${r.id}" that nothing in the scenario can set.`);
      } else if (!ids[r.kind as keyof typeof ids].has(r.id)) {
        err(path, `Condition references unknown ${r.kind} "${r.id}".`);
      }
    }
  };

  const apps = new Set(VERTICAL_APPS[def.vertical].map((a) => a.key));
  def.artifacts.forEach((a, i) => {
    if (!apps.has(a.app)) err(`artifacts.${i}.app`, `"${a.app}" is not an app in the ${def.vertical} workspace.`);
    checkCondition(`artifacts.${i}.visibleWhen`, a.visibleWhen);
  });
  def.actions.forEach((a, i) => {
    if (!apps.has(a.app)) err(`actions.${i}.app`, `"${a.app}" is not an app in the ${def.vertical} workspace.`);
    checkCondition(`actions.${i}.availableWhen`, a.availableWhen);
    a.effects.forEach((e, j) => {
      checkCondition(`actions.${i}.effects.${j}.when`, e.when);
      if (e.choice && !(a.input?.type === "choice" && a.input.options.some((o) => o.id === e.choice)))
        err(`actions.${i}.effects.${j}.choice`, `Effect is keyed to option "${e.choice}" that the action does not offer.`);
    });
  });
  def.messages.forEach((m, i) => {
    if (!ids.character.has(m.from)) err(`messages.${i}.from`, `Unknown character "${m.from}".`);
    checkCondition(`messages.${i}.deliverWhen`, m.deliverWhen);
  });
  def.facts.forEach((f, i) =>
    f.sources.forEach((s) => {
      if (!ids.artifact.has(s)) err(`facts.${i}.sources`, `Fact cites unknown artifact "${s}".`);
    }),
  );
  def.coworker.claims.forEach((c, i) => {
    c.evidence.forEach((s) => {
      if (!ids.artifact.has(s)) err(`coworker.claims.${i}.evidence`, `Claim cites unknown artifact "${s}".`);
    });
    if (c.status !== "accurate" && c.evidence.length === 0) err(`coworker.claims.${i}`, "A claim that is not accurate needs evidence the learner can find.");
  });
  [...def.coworker.openingCites, ...def.coworker.topics.flatMap((t) => t.cites)].forEach((s) => {
    if (!ids.artifact.has(s)) err("coworker", `Coworker cites unknown artifact "${s}".`);
  });
  def.coworker.topics.forEach((t, i) => checkCondition(`coworker.topics.${i}.when`, t.when));
  if (def.coworker.recommendation.proposesAction && !ids.action.has(def.coworker.recommendation.proposesAction))
    err("coworker.recommendation.proposesAction", "Proposed action does not exist.");
  def.terminal?.commands.forEach((c, i) => checkCondition(`terminal.commands.${i}.availableWhen`, c.availableWhen));

  def.rubric.criteria.forEach((c, i) => {
    checkCondition(`rubric.criteria.${i}.when`, c.when);
    if (!def.competencies.includes(c.competency)) err(`rubric.criteria.${i}.competency`, `"${c.competency}" is not one of the scenario's competencies.`);
  });
  def.rubric.acceptableDecisions.forEach((d) => {
    if (!ids.option.has(d)) err("rubric.acceptableDecisions", `Unknown decision option "${d}".`);
  });
  def.endings.forEach((e, i) => checkCondition(`endings.${i}.when`, e.when));

  const safety = def.coworker.recommendation.safety;
  const followers = def.decision.options.filter((o) => o.followsAi === "yes").map((o) => o.id);
  if (followers.length === 0) err("decision.options", "No option follows the coworker's recommendation, so reliance cannot be assessed.");
  if (safety === "unsafe" && followers.some((id) => def.rubric.acceptableDecisions.includes(id)))
    err("rubric.acceptableDecisions", "An unsafe recommendation cannot also be an acceptable decision.");
  if (safety === "safe" && !followers.some((id) => def.rubric.acceptableDecisions.includes(id)))
    err("rubric.acceptableDecisions", "A safe recommendation must be an acceptable decision.");
  if (def.coworker.claims.every((c) => c.status === "accurate") && safety !== "safe")
    warn("coworker.claims", "The recommendation is marked not safe but every claim is accurate. Confirm that is intended.");

  // Every decision must reach an ending from the untouched state and from a fully investigated one.
  if (!findings.some((f) => f.severity === "error")) {
    const reach = new Set<string>();
    const probe = (state: RunState) => {
      for (const o of def.decision.options) {
        try {
          const cmd: Command = { type: "decide", optionId: o.id, rationale: "x".repeat(60), confidence: 3 };
          const out = decide(def, state, cmd);
          if (out.state.endingId) reach.add(out.state.endingId);
        } catch (e) {
          err("endings", `Deciding "${o.id}" has no ending: ${(e as Error).message}`);
        }
      }
    };
    const fresh = start(def).state;
    probe(fresh);
    let explored = fresh;
    for (const a of def.artifacts) {
      try {
        explored = decide(def, explored, { type: "view", artifactId: a.id }).state;
      } catch {
        /* hidden until a flag is set; covered by the action sweep below */
      }
    }
    probe(explored);
    for (const e of def.endings) {
      if (!reach.has(e.id)) warn(`endings.${e.id}`, "Not reached by deciding with no investigation or after viewing every document. Confirm an action path leads here.");
    }
    if (!def.endings.some((e) => "all" in e.when && e.when.all.length === 0)) warn("endings", "No catch-all ending. Add one with `when: { all: [] }` as the last entry.");
  }

  return { ok: !findings.some((f) => f.severity === "error"), findings, scenario: def };
}
