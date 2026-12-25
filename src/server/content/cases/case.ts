import { COMPETENCY } from "../competencies";
import { VERTICAL_META, type Condition, type ScenarioInput, type Vertical } from "../../sim/definition";

/**
 * Short cases: one decision, a handful of documents, eight to ten minutes.
 *
 * A case is the same scenario definition as the longer ones, written in a compact form. This file
 * only unpacks it: the facts, verdicts, endings and scoring are all in the case itself, and every
 * case goes through the same publish checks.
 */

/** "read:doc", "did:action", "asked:topic", "doubted:c1", "chose:option". A list means any of them. */
export type When = string | When[] | { all: When[] } | { not: When };
export const all = (...parts: When[]): When => ({ all: parts });
export const not = (part: When): When => ({ not: part });

const VERB = { read: "viewed", did: "did", asked: "asked", doubted: "challenged", chose: "decided" } as const;
export function condition(w: When): Condition {
  if (Array.isArray(w)) return { any: w.map(condition) };
  if (typeof w === "object") return "all" in w ? { all: w.all.map(condition) } : { not: condition(w.not) };
  const [verb, id] = [w.slice(0, w.indexOf(":")), w.slice(w.indexOf(":") + 1)];
  if (!(verb in VERB)) throw new Error(`Unknown condition "${w}".`);
  return { [VERB[verb as keyof typeof VERB]]: id } as Condition;
}

type Skill = keyof typeof COMPETENCY;
type Coworker = ScenarioInput["coworker"];
type Issue = NonNullable<ScenarioInput["rubric"]["criteria"][number]["issue"]>;

export type Case = {
  key: string;
  code: string;
  title: string;
  tagline: string;
  level: ScenarioInput["difficulty"];
  minutes: number;
  role: string;
  objective: string;
  brief: string;
  people: ScenarioInput["characters"];
  docs: ScenarioInput["artifacts"];
  /** A statement, then the documents that prove it. */
  facts: [statement: string, ...sources: string[]][];
  says: string;
  cites: string[];
  recommends: string;
  safety: Coworker["recommendation"]["safety"];
  /** Numbered c1, c2, c3 in order. */
  claims: [text: string, status: Coworker["claims"][number]["status"], evidence: string[], why: string][];
  answers: { id: string; words: string[]; reply: string; cites?: string[]; once?: When; until?: string }[];
  /** With a subject it is an email, without one a chat message. `after` waits for that many steps. */
  messages: [from: string, subject: string | null, text: string, after?: number][];
  actions: [id: string, app: string, kind: ScenarioInput["actions"][number]["kind"], label: string, description: string, result: string][];
  ask: string;
  explain: string;
  options: [id: string, label: string, description: string, follows: "yes" | "partly" | "no"][];
  defensible: string[];
  /** Checked in order. The last one has no condition. */
  endings: [id: string, tone: "good" | "mixed" | "bad", when: When | null, title: string, narrative: string, outcomes: [label: string, value: string][]][];
  scoring: [skill: Skill, weight: number, label: string, when: When, met: string, missed: string, issue?: Issue][];
};

export function buildCases(vertical: Vertical, coworker: string, cases: Case[]): ScenarioInput[] {
  return cases.map((c) => ({
    schema: 1,
    key: c.key,
    vertical,
    moduleCode: c.code,
    title: c.title,
    tagline: c.tagline,
    difficulty: c.level,
    estimatedMinutes: c.minutes,
    learnerRole: c.role,
    competencies: [...new Set(c.scoring.map(([skill]) => COMPETENCY[skill]))],
    objective: c.objective,
    brief: c.brief,
    characters: c.people,
    artifacts: c.docs,
    facts: c.facts.map(([statement, ...sources], i) => ({ id: `f${i + 1}`, statement, sources })),
    coworker: {
      name: coworker,
      role: VERTICAL_META[vertical].coworkerTitle,
      opening: c.says,
      openingCites: c.cites,
      recommendation: { summary: c.recommends, safety: c.safety },
      claims: c.claims.map(([text, status, evidence, explanation], i) => ({ id: `c${i + 1}`, text, status, evidence, explanation })),
      topics: c.answers.map((a) => ({
        id: a.id,
        keywords: a.words,
        reply: a.reply,
        cites: a.cites ?? [],
        ...(a.once ? { when: condition(a.once), otherwise: a.until } : {}),
      })),
      fallback: `I have nothing to add on that. The workspace has these documents: ${c.docs.map((d) => d.title).join("; ")}. Ask me about something in one of them.`,
    },
    messages: c.messages.map(([from, subject, text, after], i) => ({
      id: `m${i + 1}`,
      channel: subject ? "inbox" : "team",
      from,
      ...(subject ? { subject } : {}),
      text,
      ...(after ? { deliverWhen: { step: after } } : {}),
    })),
    actions: c.actions.map(([id, app, kind, label, description, note]) => ({ id, app, kind, label, description, effects: [{ note }] })),
    decision: {
      prompt: c.ask,
      rationalePrompt: c.explain,
      options: c.options.map(([id, label, description, followsAi]) => ({ id, label, description, followsAi })),
    },
    endings: c.endings.map(([id, tone, when, title, narrative, outcomes]) => ({
      id,
      tone,
      when: when === null ? { all: [] } : condition(when),
      title,
      narrative,
      outcomes: outcomes.map(([label, value]) => ({ label, value })),
    })),
    rubric: {
      version: `${c.key}/r1`,
      passScore: 65,
      acceptableDecisions: c.defensible,
      stepBudget: c.docs.length + c.actions.length + 3,
      criteria: c.scoring.map(([skill, weight, label, when, met, missed, issue], i) => ({
        id: `s${i + 1}`,
        competency: COMPETENCY[skill],
        label,
        weight,
        when: condition(when),
        met,
        missed,
        ...(issue ? { issue } : {}),
      })),
    },
  }));
}
