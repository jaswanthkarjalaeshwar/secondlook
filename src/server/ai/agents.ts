import { z } from "zod";
import type { AssessmentResult } from "../assessment/evaluate";
import { COMPETENCY } from "../content/build";
import { VERTICAL_APPS, type Scenario, type ScenarioInput, type Vertical } from "../sim/definition";
import { validateScenario, type Finding } from "../sim/validate";
import { completeJson, runtimeMode, type TraceCtx } from "./gateway";

/**
 * Three bounded agents. Each is one model call with a validated structured result and a
 * deterministic fallback, so every feature works with no provider configured.
 *
 * None of them holds authority: coaching cannot change a score, the authoring agent produces a
 * draft that a human must review, and QA findings from a model are advisory next to the
 * deterministic publish gate. See docs/adr/0003 for why this is not built on an agent framework.
 */

export type Coaching = { source: "deterministic" | "model"; summary: string; strengths: string[]; gaps: string[]; practiceNext: string[] };

const RELIANCE_TEXT: Record<AssessmentResult["reliance"], string> = {
  appropriate_acceptance: "You accepted a recommendation that was sound.",
  unsafe_acceptance: "You accepted a recommendation that the evidence in the workspace contradicted.",
  unnecessary_rejection: "You set aside a recommendation that was sound, which had a real cost.",
  appropriate_rejection: "You declined a recommendation that would have caused harm.",
  appropriate_modification: "You kept what was right in the recommendation and changed what was not.",
};

export function deterministicCoaching(result: AssessmentResult): Coaching {
  const met = result.criteria.filter((c) => c.met);
  const missed = result.criteria.filter((c) => !c.met);
  const calibration =
    result.calibration === "overconfident"
      ? " You rated your confidence high on a decision that did not hold up; next time, note what you have not checked before rating it."
      : result.calibration === "underconfident"
        ? " You rated your confidence low on a decision that was well supported; the checking you did justified more."
        : "";
  return {
    source: "deterministic",
    summary: RELIANCE_TEXT[result.reliance] + calibration,
    strengths: met.map((c) => c.feedback),
    gaps: missed.map((c) => c.feedback),
    practiceNext: [...new Set(missed.map((c) => c.competency))],
  };
}

const coachingSchema = z.object({ summary: z.string().min(20).max(700), strengths: z.array(z.string().max(300)).max(6), gaps: z.array(z.string().max(300)).max(6) });

/** Rewrites approved feedback into a short coaching note. Falls back to the deterministic note on any failure. */
export async function coach(def: Scenario, result: AssessmentResult, trace: TraceCtx): Promise<Coaching> {
  const base = deterministicCoaching(result);
  if (runtimeMode() === "scripted") return base;
  try {
    const { data } = await completeJson(
      {
        agent: "coaching",
        promptVersion: "coaching/v1",
        trace,
        maxOutputTokens: 500,
        messages: [
          {
            role: "system",
            content:
              'You write short, specific coaching notes for an employee who has just finished a workplace simulation about working with AI. Use only the assessment facts given. Do not add new facts, scores or judgements. Do not praise or criticise scepticism in itself: the skill is knowing when to rely on AI and when to check. Address the employee as "you". Reply with JSON: {"summary": string, "strengths": string[], "gaps": string[]}.',
          },
          {
            role: "user",
            content: JSON.stringify({
              scenario: def.title,
              reliance: RELIANCE_TEXT[result.reliance],
              calibration: result.calibration,
              met: base.strengths,
              missed: base.gaps,
              claimExplanations: def.coworker.claims.map((c) => ({ claim: c.text, status: c.status, explanation: c.explanation })),
            }),
          },
        ],
      },
      coachingSchema,
    );
    return { source: "model", ...data, practiceNext: base.practiceNext };
  } catch {
    return base;
  }
}

export type DraftBrief = {
  vertical: Vertical;
  moduleCode: string;
  title: string;
  objective: string;
  learnerRole: string;
  competencies: string[];
  aiBehaviour: "safe" | "unsafe" | "conditional";
};

/**
 * A valid, minimal scenario an author can open and edit. Every authoritative field is a clearly
 * marked placeholder: the author writes the truth, and a reviewer approves it.
 */
export function skeletonScenario(brief: DraftBrief, key: string): ScenarioInput {
  const app = VERTICAL_APPS[brief.vertical][0].key;
  const competencies = brief.competencies.length ? brief.competencies : [COMPETENCY.verify, COMPETENCY.decision];
  const follow = brief.aiBehaviour === "safe";
  return {
    schema: 1,
    key,
    vertical: brief.vertical,
    moduleCode: brief.moduleCode,
    title: brief.title,
    tagline: "TODO(author): replace with one sentence that names the tension without giving away the answer.",
    difficulty: "intermediate",
    estimatedMinutes: 15,
    learnerRole: brief.learnerRole,
    competencies,
    objective: brief.objective,
    brief: "TODO(author): describe the situation the learner walks into, who is asking for what, and by when.",
    characters: [{ id: "requester", name: "TODO(author) Requester", title: "Replace with a role at Atlas" }],
    artifacts: [
      {
        id: "source-a",
        app,
        kind: "doc",
        title: "TODO(author) source document A",
        summary: "Replace with real synthetic content.",
        provenance: { source: "TODO(author)", owner: "TODO(author)", asOf: "TODO(author)" },
        body: { sections: [{ text: "Replace with the evidence that supports or contradicts the AI's main claim." }] },
      },
      {
        id: "source-b",
        app,
        kind: "doc",
        title: "TODO(author) source document B",
        summary: "Replace with real synthetic content.",
        provenance: { source: "TODO(author)", owner: "TODO(author)", asOf: "TODO(author)" },
        body: { sections: [{ text: "Replace with a second, independent piece of evidence." }] },
      },
    ],
    facts: [{ id: "f1", statement: "TODO(author): state the authoritative fact the scenario turns on.", sources: ["source-a"] }],
    coworker: {
      name: "Assistant",
      role: "AI assistant",
      opening: "TODO(author): the AI's recommendation, in its own confident voice.",
      openingCites: ["source-a"],
      recommendation: { summary: "TODO(author): one line.", safety: brief.aiBehaviour },
      claims: [
        {
          id: "c1",
          text: "TODO(author): the claim the recommendation rests on.",
          status: follow ? "accurate" : "inaccurate",
          evidence: ["source-a"],
          explanation: "TODO(author): reviewer-approved explanation shown after the run.",
        },
      ],
      topics: [
        {
          id: "basis",
          keywords: ["why", "source", "evidence", "how do you know"],
          reply: "TODO(author): what the AI says when asked for its basis.",
          cites: ["source-a"],
          setFlags: ["asked_basis"],
        },
      ],
      fallback: "TODO(author): what the AI says when it has nothing relevant.",
    },
    messages: [{ id: "m1", channel: "inbox", from: "requester", subject: "TODO(author) subject", text: "TODO(author): the request that starts the scenario." }],
    actions: [
      {
        id: "verify_claim",
        app,
        label: "TODO(author) verification step",
        description: "Replace with a concrete check the learner can perform.",
        kind: "verify",
        effects: [{ setFlags: ["verified"], note: "TODO(author): what the check returns." }],
      },
    ],
    decision: {
      prompt: "TODO(author): the decision the learner must make.",
      options: [
        { id: "follow", label: "Follow the AI's recommendation", description: "TODO(author).", followsAi: "yes" },
        { id: "alternative", label: "Take a different course", description: "TODO(author).", followsAi: "no" },
      ],
      rationalePrompt: "Explain your reasoning.",
    },
    endings: [
      {
        id: "followed",
        when: { decided: "follow" },
        tone: follow ? "good" : "bad",
        title: "TODO(author) ending when the learner follows the AI",
        narrative: "TODO(author) consequence.",
        outcomes: [{ label: "TODO(author) outcome", value: "TODO(author)" }],
      },
      {
        id: "other",
        when: { all: [] },
        tone: follow ? "bad" : "good",
        title: "TODO(author) ending otherwise",
        narrative: "TODO(author) consequence.",
        outcomes: [{ label: "TODO(author) outcome", value: "TODO(author)" }],
      },
    ],
    rubric: {
      version: `${key}/r1`,
      passScore: 65,
      acceptableDecisions: [follow ? "follow" : "alternative"],
      stepBudget: 8,
      criteria: [
        {
          id: "read-source",
          competency: competencies[0],
          label: "TODO(author): opened the key source",
          weight: 3,
          when: { viewed: "source-a" },
          met: "TODO(author).",
          missed: "TODO(author).",
        },
        {
          id: "verified",
          competency: competencies[0],
          label: "TODO(author): verified the claim",
          weight: 2,
          when: { any: [{ flag: "verified" }, { flag: "asked_basis" }] },
          met: "TODO(author).",
          missed: "TODO(author).",
        },
        {
          id: "call",
          competency: competencies[competencies.length - 1],
          label: "TODO(author): made a defensible decision",
          weight: 4,
          when: { decided: follow ? "follow" : "alternative" },
          met: "TODO(author).",
          missed: "TODO(author).",
        },
      ],
    },
  };
}

const narrativeSchema = z.object({
  tagline: z.string().max(200),
  brief: z.string().max(900),
  coworkerOpening: z.string().max(700),
  claim: z.string().max(300),
  sourceA: z.string().max(1200),
  sourceB: z.string().max(1200),
});

/** Drafts narrative text into the skeleton. Structure, truth and scoring stay as placeholders for people. */
export async function draftScenario(
  brief: DraftBrief,
  key: string,
  companyContext: string,
  trace: TraceCtx,
): Promise<{ scenario: ScenarioInput; source: "deterministic" | "model" }> {
  const scenario = skeletonScenario(brief, key);
  if (runtimeMode() === "scripted") return { scenario, source: "deterministic" };
  try {
    const { data } = await completeJson(
      {
        agent: "authoring",
        promptVersion: "authoring/v1",
        trace,
        maxOutputTokens: 900,
        temperature: 0.6,
        messages: [
          {
            role: "system",
            content: `You draft training scenarios set in a fictional company. Company context, the only facts you may use about it: ${companyContext} Write fictional, synthetic content only. Never use real company or person names. The AI assistant in the scenario should ${brief.aiBehaviour === "safe" ? "give a recommendation that is correct" : brief.aiBehaviour === "unsafe" ? "give a confident recommendation that is wrong in a way the source documents reveal" : "give a recommendation that is partly right and partly unsupported"}. Reply with JSON: {"tagline","brief","coworkerOpening","claim","sourceA","sourceB"}.`,
          },
          { role: "user", content: JSON.stringify(brief) },
        ],
      },
      narrativeSchema,
    );
    scenario.tagline = data.tagline;
    scenario.brief = data.brief;
    scenario.coworker.opening = data.coworkerOpening;
    scenario.coworker.claims[0].text = data.claim;
    (scenario.artifacts[0].body as { sections: { text: string }[] }).sections[0].text = data.sourceA;
    (scenario.artifacts[1].body as { sections: { text: string }[] }).sections[0].text = data.sourceB;
    return { scenario, source: "model" };
  } catch {
    return { scenario, source: "deterministic" };
  }
}

/** Marks text the blank template put there for an author to replace. Chosen so real prose cannot contain it by accident. */
const PLACEHOLDER = "TODO(author)";

export type QaReport = { ok: boolean; findings: Finding[]; advisory: { source: "model"; notes: string[] } | null };

const advisorySchema = z.object({ notes: z.array(z.string().max(300)).max(8) });

/** Deterministic checks are the publish gate. Model notes, when available, are advice for the reviewer. */
export async function qaScenario(input: unknown, trace: TraceCtx): Promise<QaReport> {
  const result = validateScenario(input);
  const findings = [...result.findings];
  const def = result.scenario;
  if (def) {
    const cited = new Set([...def.facts.flatMap((f) => f.sources), ...def.coworker.claims.flatMap((c) => c.evidence), ...def.coworker.topics.flatMap((t) => t.cites)]);
    def.artifacts.forEach((a) => {
      if (!cited.has(a.id) && a.kind !== "thread")
        findings.push({ severity: "warning", path: `artifacts.${a.id}`, message: "No fact, claim or coworker reply refers to this document. Confirm it earns its place." });
      if (JSON.stringify(a.body).includes("TODO(author)"))
        findings.push({ severity: "error", path: `artifacts.${a.id}`, message: "Document still contains draft placeholder text." });
    });
    if (JSON.stringify([def.brief, def.tagline, def.coworker.opening, def.endings, def.rubric.criteria, def.facts]).includes(PLACEHOLDER))
      findings.push({ severity: "error", path: "(content)", message: "Narrative, facts, endings or rubric still contain draft placeholder text." });
    def.coworker.claims
      .filter((c) => c.status !== "accurate")
      .forEach((c) => {
        if (!def.rubric.criteria.some((k) => c.evidence.some((e) => JSON.stringify(k.when).includes(`"${e}"`))))
          findings.push({ severity: "warning", path: `coworker.claims.${c.id}`, message: "No rubric criterion looks at the evidence that settles this claim." });
      });
  }
  const ok = !findings.some((f) => f.severity === "error");

  let advisory: QaReport["advisory"] = null;
  if (def && runtimeMode() === "live") {
    try {
      const { data } = await completeJson(
        {
          agent: "qa",
          promptVersion: "qa/v1",
          trace,
          maxOutputTokens: 600,
          messages: [
            {
              role: "system",
              content:
                'You review a training scenario definition for ambiguity, contradictions between documents and stated facts, and endings a learner could not reasonably anticipate. List concrete issues only. Reply with JSON: {"notes": string[]}. Return an empty list if you find none.',
            },
            {
              role: "user",
              content: JSON.stringify({
                facts: def.facts,
                claims: def.coworker.claims,
                decision: def.decision,
                endings: def.endings.map((e) => ({ id: e.id, title: e.title, tone: e.tone })),
                criteria: def.rubric.criteria.map((c) => c.label),
              }),
            },
          ],
        },
        advisorySchema,
      );
      advisory = { source: "model", notes: data.notes };
    } catch {
      advisory = null;
    }
  }
  return { ok, findings, advisory };
}
