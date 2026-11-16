import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";
import type { ScenarioInput } from "../../sim/definition";
import { completeJson, runtimeMode, type TraceCtx } from "../gateway";
import { runWorkflow, type WorkflowRun } from "./runtime";

export type DraftBrief = {
  vertical: import("../../sim/definition").Vertical;
  moduleCode: string;
  title: string;
  objective: string;
  learnerRole: string;
  competencies: string[];
  aiBehaviour: "safe" | "unsafe" | "conditional";
};

/**
 * Scenario drafting as a typed workflow: generate → apply.
 *
 * The model writes narrative prose only. Structure, facts, claims, evidence, endings and the
 * rubric were fixed by `skeletonScenario` and remain placeholders for a human author and a
 * second reviewer. A draft is never publishable and never changes a published version.
 */

const AUTHORING_PROMPT_VERSION = "authoring/v1";

const narrativeSchema = z.object({
  tagline: z.string().max(200),
  brief: z.string().max(900),
  coworkerOpening: z.string().max(700),
  claim: z.string().max(300),
  sourceA: z.string().max(1200),
  sourceB: z.string().max(1200),
});

const inputSchema = z.object({
  scenario: z.custom<ScenarioInput>((v) => typeof v === "object" && v !== null),
  brief: z.object({
    vertical: z.string(),
    moduleCode: z.string(),
    title: z.string(),
    objective: z.string(),
    learnerRole: z.string(),
    competencies: z.array(z.string()),
    aiBehaviour: z.enum(["safe", "unsafe", "conditional"]),
  }),
  companyContext: z.string().max(4000),
});

const generatedSchema = z.object({
  scenario: z.custom<ScenarioInput>((v) => typeof v === "object" && v !== null),
  brief: inputSchema.shape.brief,
  narrative: narrativeSchema.nullable(),
  errorCategory: z.string().nullable(),
});
const outputSchema = z.object({ scenario: z.custom<ScenarioInput>((v) => typeof v === "object" && v !== null), source: z.enum(["deterministic", "model"]), errorCategory: z.string().nullable() });

function buildAuthoringWorkflow(args: { trace: TraceCtx }) {
  const generate = createStep({
    id: "generate",
    inputSchema,
    outputSchema: generatedSchema,
    execute: async ({ inputData }) => {
      const carry = { scenario: inputData.scenario, brief: inputData.brief };
      if (runtimeMode() === "scripted") return { ...carry, narrative: null, errorCategory: null };
      try {
        const { data } = await completeJson(
          {
            agent: "authoring",
            promptVersion: AUTHORING_PROMPT_VERSION,
            trace: args.trace,
            maxOutputTokens: 900,
            temperature: 0.6,
            messages: [
              {
                role: "system",
                content: `You draft training scenarios set in a fictional company. Company context, the only facts you may use about it: ${inputData.companyContext} Write fictional, synthetic content only. Never use real company or person names. The AI assistant in the scenario should ${inputData.brief.aiBehaviour === "safe" ? "give a recommendation that is correct" : inputData.brief.aiBehaviour === "unsafe" ? "give a confident recommendation that is wrong in a way the source documents reveal" : "give a recommendation that is partly right and partly unsupported"}. Reply with JSON: {"tagline","brief","coworkerOpening","claim","sourceA","sourceB"}.`,
              },
              { role: "user", content: JSON.stringify(inputData.brief) },
            ],
          },
          narrativeSchema,
        );
        return { ...carry, narrative: data, errorCategory: null };
      } catch (e) {
        return { ...carry, narrative: null, errorCategory: (e as { category?: string }).category ?? "workflow" };
      }
    },
  });

  const apply = createStep({
    id: "apply",
    inputSchema: generatedSchema,
    outputSchema,
    execute: async ({ inputData }) => {
      const scenario = structuredClone(inputData.scenario);
      const { narrative } = inputData;
      if (!narrative) return { scenario, source: "deterministic" as const, errorCategory: inputData.errorCategory };
      scenario.tagline = narrative.tagline;
      scenario.brief = narrative.brief;
      scenario.coworker.opening = narrative.coworkerOpening;
      scenario.coworker.claims[0].text = narrative.claim;
      (scenario.artifacts[0].body as { sections: { text: string }[] }).sections[0].text = narrative.sourceA;
      (scenario.artifacts[1].body as { sections: { text: string }[] }).sections[0].text = narrative.sourceB;
      return { scenario, source: "model" as const, errorCategory: null };
    },
  });

  return createWorkflow({ id: "authoring.draft", inputSchema, outputSchema })
    .then(generate)
    .then(apply)
    .commit();
}

export async function runAuthoringWorkflow(input: {
  scenario: ScenarioInput;
  brief: DraftBrief;
  companyContext: string;
  trace: TraceCtx;
}): Promise<{ scenario: ScenarioInput; source: "deterministic" | "model"; errorCategory: string | null }> {
  return runWorkflow({
    name: "authoring.draft",
    agent: "authoring",
    trace: input.trace,
    attrs: { prompt_version: AUTHORING_PROMPT_VERSION, vertical: input.brief.vertical },
    execute: async (spanId) => {
      const workflow = buildAuthoringWorkflow({ trace: { ...input.trace, parentId: spanId } });
      const run = await workflow.createRun();
      return (await run.start({
        inputData: { scenario: input.scenario, brief: input.brief, companyContext: input.companyContext },
      })) as unknown as WorkflowRun<z.infer<typeof outputSchema>>;
    },
  });
}
