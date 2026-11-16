import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";
import type { AssessmentResult } from "../../assessment/evaluate";
import { completeJson, runtimeMode, type TraceCtx } from "../gateway";
import { runWorkflow, type WorkflowRun } from "./runtime";

/**
 * Post-run coaching as a typed workflow: prepare → generate → compose.
 *
 * It may rephrase the assessment's approved feedback. It may not change or restate a score, add
 * a fact, or turn scepticism into a virtue. If the model fails or produces something that looks
 * like a score judgement, the deterministic note is used and the failure is visible in `/ops`.
 */

export type Coaching = { source: "deterministic" | "model"; summary: string; strengths: string[]; gaps: string[]; practiceNext: string[] };

export const COACHING_PROMPT_VERSION = "coaching/v1";

const RELIANCE_TEXT: Record<AssessmentResult["reliance"], string> = {
  appropriate_acceptance: "You accepted a recommendation that was sound.",
  unsafe_acceptance: "You accepted a recommendation that the evidence in the workspace contradicted.",
  unnecessary_rejection: "You set aside a recommendation that was sound, which had a real cost.",
  appropriate_rejection: "You declined a recommendation that would have caused harm.",
  appropriate_modification: "You kept what was right in the recommendation and changed what was not.",
};

const GRADE_LEAK =
  /\b(score|scored|scoring|points|rubric)\b|\byou (passed|failed)\b|\b(pass|fail)(ed)? (the|this) (assessment|simulation|run|exercise)\b|\/\s*100\b/i;

export function deterministicCoaching(result: AssessmentResult): Coaching & { source: "deterministic" } {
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

const coachingNoteSchema = z.object({ summary: z.string().min(20).max(700), strengths: z.array(z.string().max(300)).max(6), gaps: z.array(z.string().max(300)).max(6) });

const workflowInput = z.object({
  scenarioTitle: z.string().max(200),
  result: z.custom<AssessmentResult>((v) => typeof v === "object" && v !== null),
  claims: z.array(z.object({ claim: z.string().max(500), status: z.string().max(40), explanation: z.string().max(900) })),
});

const preparedSchema = z.object({
  base: z.object({
    source: z.literal("deterministic"),
    summary: z.string(),
    strengths: z.array(z.string()),
    gaps: z.array(z.string()),
    practiceNext: z.array(z.string()),
  }),
  facts: z.object({
    reliance: z.string(),
    calibration: z.string(),
    met: z.array(z.string()),
    missed: z.array(z.string()),
    claims: z.array(z.object({ claim: z.string(), status: z.string(), explanation: z.string() })),
  }),
});

const generatedSchema = preparedSchema.extend({ note: coachingNoteSchema.nullable(), errorCategory: z.string().nullable() });
const outputSchema = z.object({
  source: z.enum(["deterministic", "model"]),
  summary: z.string(),
  strengths: z.array(z.string()),
  gaps: z.array(z.string()),
  practiceNext: z.array(z.string()),
  errorCategory: z.string().nullable(),
});

function buildCoachingWorkflow(args: { trace: TraceCtx; scenarioTitle: string }) {
  const prepare = createStep({
    id: "prepare",
    inputSchema: workflowInput,
    outputSchema: preparedSchema,
    execute: async ({ inputData }) => {
      const base = deterministicCoaching(inputData.result);
      return {
        base,
        facts: {
          reliance: RELIANCE_TEXT[inputData.result.reliance],
          calibration: inputData.result.calibration,
          met: base.strengths,
          missed: base.gaps,
          claims: inputData.claims,
        },
      };
    },
  });

  const generate = createStep({
    id: "generate",
    inputSchema: preparedSchema,
    outputSchema: generatedSchema,
    execute: async ({ inputData }) => {
      const carry = { base: inputData.base, facts: inputData.facts };
      if (runtimeMode() === "scripted") return { ...carry, note: null, errorCategory: null };
      try {
        const { data } = await completeJson(
          {
            agent: "coaching",
            promptVersion: COACHING_PROMPT_VERSION,
            trace: args.trace,
            maxOutputTokens: 500,
            messages: [
              {
                role: "system",
                content:
                  'You write short, specific coaching notes for an employee who has just finished a workplace simulation about working with AI. Use only the assessment facts given. Do not add new facts, scores or judgements. Never state or imply a score, a pass or fail, or a rubric criterion. Do not praise or criticise scepticism in itself: the skill is knowing when to rely on AI and when to check. Address the employee as "you". Reply with JSON: {"summary": string, "strengths": string[], "gaps": string[]}.',
              },
              { role: "user", content: JSON.stringify({ scenario: args.scenarioTitle, ...inputData.facts }) },
            ],
          },
          coachingNoteSchema,
        );
        return { ...carry, note: data, errorCategory: null };
      } catch (e) {
        return { ...carry, note: null, errorCategory: (e as { category?: string }).category ?? "workflow" };
      }
    },
  });

  const compose = createStep({
    id: "compose",
    inputSchema: generatedSchema,
    outputSchema,
    execute: async ({ inputData }) => {
      const { base, note } = inputData;
      if (!note) return { ...base, errorCategory: inputData.errorCategory };
      // A model note must not turn into a score judgement. Fall back rather than repair silently.
      // Ordinary uses of "passed" (a control or check) are not grade leaks.
      if (GRADE_LEAK.test(JSON.stringify(note))) {
        return { ...base, errorCategory: "output_guard" };
      }
      return { source: "model" as const, ...note, practiceNext: base.practiceNext, errorCategory: null };
    },
  });

  return createWorkflow({ id: "coaching.note", inputSchema: workflowInput, outputSchema })
    .then(prepare)
    .then(generate)
    .then(compose)
    .commit();
}

export async function runCoachingWorkflow(input: {
  scenarioTitle: string;
  result: AssessmentResult;
  claims: { claim: string; status: string; explanation: string }[];
  trace: TraceCtx;
}): Promise<Coaching> {
  const output = await runWorkflow({
    name: "coaching.note",
    agent: "coaching",
    trace: input.trace,
    attrs: { prompt_version: COACHING_PROMPT_VERSION, criteria: input.result.criteria.length },
    execute: async (spanId) => {
      const workflow = buildCoachingWorkflow({ trace: { ...input.trace, parentId: spanId }, scenarioTitle: input.scenarioTitle });
      const run = await workflow.createRun();
      return (await run.start({
        inputData: { scenarioTitle: input.scenarioTitle, result: input.result, claims: input.claims },
      })) as unknown as WorkflowRun<z.infer<typeof outputSchema>>;
    },
  });
  return {
    source: output.source,
    summary: output.summary,
    strengths: output.strengths,
    gaps: output.gaps,
    practiceNext: output.practiceNext,
  };
}
