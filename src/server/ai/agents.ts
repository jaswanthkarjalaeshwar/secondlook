import type { AssessmentResult } from "../assessment/evaluate";
import { COMPETENCY } from "../content/build";
import { VERTICAL_APPS, type Scenario, type ScenarioInput } from "../sim/definition";
import type { TraceCtx } from "./gateway";
import { deterministicCoaching, runCoachingWorkflow, type Coaching } from "./workflows/coaching";
import { runAuthoringWorkflow, type DraftBrief } from "./workflows/authoring";
import { runQaWorkflow, type QaReport } from "./workflows/qa";

/**
 * Four bounded agents, each a typed Mastra workflow with a validated result and a deterministic
 * fallback, so every feature works with no provider configured.
 *
 * None of them holds authority: coaching cannot change a score, the authoring agent produces a
 * draft that a human must review, and QA findings from a model are advisory next to the
 * deterministic publish gate. See ADR 0006.
 */

export { deterministicCoaching, type Coaching };
export type { DraftBrief, QaReport };

/** Rewrites approved feedback into a short coaching note. Falls back to the deterministic note on any failure. */
export async function coach(def: Scenario, result: AssessmentResult, trace: TraceCtx): Promise<Coaching> {
  try {
    return await runCoachingWorkflow({
      scenarioTitle: def.title,
      result,
      claims: def.coworker.claims.map((c) => ({ claim: c.text, status: c.status, explanation: c.explanation })),
      trace,
    });
  } catch {
    return deterministicCoaching(result);
  }
}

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

/** Drafts narrative text into the skeleton. Structure, truth and scoring stay as placeholders for people. */
export async function draftScenario(
  brief: DraftBrief,
  key: string,
  companyContext: string,
  trace: TraceCtx,
): Promise<{ scenario: ScenarioInput; source: "deterministic" | "model" }> {
  const scenario = skeletonScenario(brief, key);
  try {
    const out = await runAuthoringWorkflow({ scenario, brief, companyContext, trace });
    return { scenario: out.scenario, source: out.source };
  } catch {
    return { scenario, source: "deterministic" };
  }
}

/** Deterministic checks are the publish gate. Model notes, when available, are advice for the reviewer. */
export async function qaScenario(input: unknown, trace: TraceCtx): Promise<QaReport> {
  // A failed QA workflow must fail the check, never silently pass it.
  return runQaWorkflow({ definition: input, trace });
}
