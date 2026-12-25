import { scenarioSchema, VERTICAL_APPS, type Condition, type Scenario } from "./definition";
import { decide, start, type Command, type RunState } from "./engine";
import { toLearnerView } from "./view";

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
  else if ("reached" in c) out.push({ kind: "stage", id: c.reached });
  else if ("challenged" in c) out.push({ kind: "claim", id: c.challenged });
  else if ("flag" in c) out.push({ kind: "flag", id: c.flag });
  return out;
}

/**
 * Structural and semantic checks a scenario must pass before it can be published.
 * Deterministic on purpose: the publish gate must not depend on a model's opinion.
 */
export function validateScenario(input: unknown): { ok: boolean; findings: Finding[]; scenario?: Scenario; paths?: Record<string, string[]> } {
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
    stage: new Set(def.stages.map((s) => s.id)),
    claim: new Set(def.coworker.claims.map((c) => c.id)),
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

  // Text people will read has to be there. The structure allows empty strings so that drafts can be saved.
  const written = (path: string, what: string, value: string | undefined) => {
    if (!value?.trim()) err(path, `${what} is empty.`);
  };
  for (const [key, what] of [
    ["tagline", "The tagline"],
    ["learnerRole", "The learner's role"],
    ["objective", "The learning objective"],
    ["brief", "The situation brief"],
  ] as const)
    written(key, what, def[key]);
  def.characters.forEach((c, i) => written(`characters.${i}.name`, "A person's name", c.name));
  def.artifacts.forEach((a, i) => written(`artifacts.${i}.title`, "A document title", a.title));
  def.facts.forEach((f, i) => written(`facts.${i}.statement`, "A fact", f.statement));
  written("coworker.opening", "The AI's opening recommendation", def.coworker.opening);
  written("coworker.recommendation.summary", "The one-line recommendation", def.coworker.recommendation.summary);
  def.coworker.claims.forEach((c, i) => {
    written(`coworker.claims.${i}.text`, "A claim", c.text);
    written(`coworker.claims.${i}.explanation`, "A claim's explanation", c.explanation);
  });
  def.coworker.topics.forEach((t, i) => written(`coworker.topics.${i}.reply`, "An answer", t.reply));
  def.messages.forEach((m, i) => written(`messages.${i}.text`, "A message", m.text));
  def.actions.forEach((a, i) => {
    written(`actions.${i}.label`, "An action's button label", a.label);
    a.effects.forEach((e, j) => written(`actions.${i}.effects.${j}.note`, "What the learner is told after an action", e.note));
  });
  written("decision.prompt", "The decision prompt", def.decision.prompt);
  def.decision.options.forEach((o, i) => written(`decision.options.${i}.label`, "An option", o.label));
  def.endings.forEach((e, i) => {
    written(`endings.${i}.title`, "An ending's title", e.title);
    written(`endings.${i}.narrative`, "What happens in an ending", e.narrative);
  });
  def.rubric.criteria.forEach((c, i) => {
    written(`rubric.criteria.${i}.label`, "A criterion", c.label);
    written(`rubric.criteria.${i}.met`, "The feedback when a criterion is met", c.met);
    written(`rubric.criteria.${i}.missed`, "The feedback when a criterion is missed", c.missed);
  });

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

  // Nothing the learner or the coworker's replies can show may contain review-only text.
  const visible = JSON.stringify([
    toLearnerView(def, start(def).state),
    def.artifacts.map((a) => a.body),
    def.messages.map((m) => m.text),
    def.coworker.topics.map((t) => [t.reply, t.otherwise]),
    def.actions.map((a) => a.effects.map((e) => e.note)),
  ]);
  const hidden: [string, string][] = [
    ...def.coworker.claims.map((c) => [`coworker.claims.${c.id}.explanation`, c.explanation] as [string, string]),
    ...def.endings.map((e) => [`endings.${e.id}.narrative`, e.narrative] as [string, string]),
    ...def.rubric.criteria.flatMap(
      (c) =>
        [
          [`rubric.criteria.${c.id}.met`, c.met],
          [`rubric.criteria.${c.id}.missed`, c.missed],
        ] as [string, string][],
    ),
  ];
  for (const [path, text] of hidden)
    if (text.length > 24 && visible.includes(JSON.stringify(text).slice(1, -1)))
      err(path, "This review-only text also appears in something the learner can see during the session.");

  let paths: Record<string, string[]> = {};
  if (!findings.some((f) => f.severity === "error")) {
    const search = explore(def);
    paths = search.paths;
    for (const o of def.decision.options) if (!search.decidable.has(o.id)) err("decision.options", `No reachable state lets the learner choose "${o.id}" and get an ending.`);
    for (const e of def.endings) {
      if (search.paths[e.id]) continue;
      if (search.exhausted) err(`endings.${e.id}`, "Unreachable: no sequence of learner actions leads to this ending.");
      else warn(`endings.${e.id}`, `Not reached within ${search.visited} explored states. Confirm a path leads here.`);
    }
    if (!def.endings.some((e) => "all" in e.when && e.when.all.length === 0)) warn("endings", "No catch-all ending. Add one with `when: { all: [] }` as the last entry.");
    def.stages.slice(0, -1).forEach((s, i) => {
      if (!search.stagesReached.has(def.stages[i + 1].id)) err(`stages.${s.id}`, "The learner can never leave this stage: its advance condition cannot be satisfied.");
    });
  }
  return { ok: !findings.some((f) => f.severity === "error"), findings, scenario: def, paths };
}

/**
 * Bounded breadth-first search over what a learner can do, probing every decision at every state
 * reached. It answers "can each ending and each stage actually be reached?" with a witness path.
 * State identity ignores re-reads and message bookkeeping, which never change a branch.
 */
function explore(def: Scenario, limit = 6000) {
  const paths: Record<string, string[]> = {};
  const decidable = new Set<string>();
  const stagesReached = new Set<string>();
  const signature = (s: RunState) =>
    JSON.stringify([
      [...s.flags].sort(),
      [...s.viewed].sort(),
      s.actions.map((a) => a.id).sort(),
      [...s.asked].sort(),
      [...s.ran].sort(),
      s.stages,
      [...(s.challenged ?? [])].sort(),
      s.metrics,
    ]);
  const variants = (a: Scenario["actions"][number]): (string | number | undefined)[] => {
    if (!a.input) return [undefined];
    if (a.input.type === "choice") return a.input.options.map((o) => o.id);
    if (a.input.type === "number") return [...new Set([a.input.min, a.input.max, ...a.effects.flatMap((e) => [e.over, e.atMost]).filter((n): n is number => n !== undefined)])];
    const filler = "x".repeat(Math.max(a.input.minLength, 1));
    return [...new Set([a.input.initial ?? filler, filler, ...a.effects.flatMap((e) => e.textIncludes ?? []).map((p) => `${filler} ${p}`)])];
  };

  // Only moves some condition can observe are worth exploring. Opening a document that no branch,
  // criterion, visibility or delivery rule mentions cannot change where the scenario goes; one such
  // document is kept so "the learner has done something" conditions can still be met.
  const observed = [
    ...def.endings.map((e) => e.when),
    ...def.rubric.criteria.map((c) => c.when),
    ...def.artifacts.map((a) => a.visibleWhen),
    ...def.actions.flatMap((a) => [a.availableWhen, ...a.effects.map((e) => e.when)]),
    ...def.messages.map((m) => m.deliverWhen),
    ...def.coworker.topics.map((t) => t.when),
    ...def.stages.map((s) => s.advanceWhen),
    ...(def.terminal?.commands.map((c) => c.availableWhen) ?? []),
  ].flatMap((c) => refs(c));
  const matters = (kind: string, id: string) => observed.some((r) => r.kind === kind && r.id === id);
  const relevantDocs = def.artifacts.filter((a, i) => i === 0 || matters("artifact", a.id));
  const relevantTopics = def.coworker.topics.filter((t) => t.setFlags.length > 0 || matters("topic", t.id));
  const relevantClaims = def.coworker.claims.filter((c) => matters("claim", c.id));

  const first = start(def).state;
  const queue: { state: RunState; path: string[] }[] = [{ state: first, path: [] }];
  const seen = new Set([signature(first)]);
  let visited = 0;
  while (queue.length && visited < limit) {
    const { state, path } = queue.shift()!;
    visited++;
    state.stages.forEach((id) => stagesReached.add(id));

    for (const o of def.decision.options) {
      try {
        const out = decide(def, state, { type: "decide", optionId: o.id, rationale: "x".repeat(60), confidence: 3 });
        decidable.add(o.id);
        if (out.state.endingId) paths[out.state.endingId] ??= [...path, `decide ${o.id}`];
      } catch {
        /* Not decidable from here: an earlier stage, or no ending. Reported by the caller if it holds everywhere. */
      }
    }

    const moves: [string, Command][] = [
      ...relevantDocs.filter((a) => !state.viewed.includes(a.id)).map((a) => [`open ${a.id}`, { type: "view", artifactId: a.id }] as [string, Command]),
      ...def.actions.flatMap((a) =>
        variants(a).map((input) => [`do ${a.id}${input === undefined ? "" : ` (${String(input).slice(0, 24)})`}`, { type: "act", actionId: a.id, input }] as [string, Command]),
      ),
      ...(def.terminal?.commands ?? []).filter((c) => !state.ran.includes(c.id)).map((c) => [`run ${c.id}`, { type: "terminal", command: c.command }] as [string, Command]),
      ...relevantTopics.filter((t) => !state.asked.includes(t.id)).map((t) => [`ask ${t.id}`, { type: "ask", topics: [t.id] }] as [string, Command]),
      ...relevantClaims.filter((c) => !(state.challenged ?? []).includes(c.id)).map((c) => [`challenge ${c.id}`, { type: "challenge", claimId: c.id }] as [string, Command]),
      ["advance", { type: "advance" }],
    ];
    for (const [label, command] of moves) {
      try {
        const next = decide(def, state, command).state;
        const key = signature(next);
        if (!seen.has(key)) {
          seen.add(key);
          queue.push({ state: next, path: [...path, label] });
        }
      } catch {
        /* Unavailable from this state. */
      }
    }
  }
  return { paths, decidable, stagesReached, visited, exhausted: queue.length === 0 };
}
