import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";
import { validateScenario, type Finding } from "../../sim/validate";
import type { Scenario } from "../../sim/definition";
import { completeJson, runtimeMode, type TraceCtx } from "../gateway";
import { runWorkflow, type WorkflowRun } from "./runtime";

/**
 * Scenario QA as a typed workflow: checks → advise → compose.
 *
 * `checks` is the publish gate and is deterministic. `advise` may add model notes for the human
 * reviewer; those notes never change `ok`, never publish, and are dropped if the call fails.
 */

const QA_PROMPT_VERSION = "qa/v1";
const PLACEHOLDER = "TODO(author)";

export type QaReport = { ok: boolean; findings: Finding[]; advisory: { source: "model"; notes: string[] } | null };

const inputSchema = z.object({ definition: z.unknown() });
const checksSchema = z.object({
  ok: z.boolean(),
  findings: z.array(z.object({ severity: z.enum(["error", "warning"]), path: z.string(), message: z.string() })),
  definition: z.custom<Scenario>((v) => typeof v === "object" && v !== null).nullable(),
});
const advisorySchema = z.object({ notes: z.array(z.string().max(300)).max(8) });
const advisedSchema = z.object({
  ok: z.boolean(),
  findings: checksSchema.shape.findings,
  advisory: z.object({ source: z.literal("model"), notes: z.array(z.string()) }).nullable(),
});
const outputSchema = z.object({ ok: z.boolean(), findings: checksSchema.shape.findings, advisory: advisedSchema.shape.advisory });

function deterministicChecks(input: unknown): z.infer<typeof checksSchema> {
  const result = validateScenario(input);
  const findings = [...result.findings];
  const def = result.scenario;
  if (def) {
    const cited = new Set([...def.facts.flatMap((f) => f.sources), ...def.coworker.claims.flatMap((c) => c.evidence), ...def.coworker.topics.flatMap((t) => t.cites)]);
    def.artifacts.forEach((a) => {
      if (!cited.has(a.id) && a.kind !== "thread")
        findings.push({ severity: "warning", path: `artifacts.${a.id}`, message: "No fact, claim or coworker reply refers to this document. Confirm it earns its place." });
      if (JSON.stringify(a.body).includes(PLACEHOLDER)) findings.push({ severity: "error", path: `artifacts.${a.id}`, message: "Document still contains draft placeholder text." });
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
  return { ok: !findings.some((f) => f.severity === "error"), findings, definition: def ?? null };
}

function buildQaWorkflow(args: { trace: TraceCtx }) {
  const checks = createStep({
    id: "checks",
    inputSchema,
    outputSchema: checksSchema,
    execute: async ({ inputData }) => deterministicChecks(inputData.definition),
  });

  const advise = createStep({
    id: "advise",
    inputSchema: checksSchema,
    outputSchema: advisedSchema,
    execute: async ({ inputData }) => {
      const carry = { ok: inputData.ok, findings: inputData.findings };
      if (!inputData.definition || runtimeMode() !== "live") return { ...carry, advisory: null };
      try {
        const { data } = await completeJson(
          {
            agent: "qa",
            promptVersion: QA_PROMPT_VERSION,
            trace: args.trace,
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
                  facts: inputData.definition.facts,
                  claims: inputData.definition.coworker.claims,
                  decision: inputData.definition.decision,
                  endings: inputData.definition.endings.map((e) => ({ id: e.id, title: e.title, tone: e.tone })),
                  criteria: inputData.definition.rubric.criteria.map((c) => c.label),
                }),
              },
            ],
          },
          advisorySchema,
        );
        return { ...carry, advisory: { source: "model" as const, notes: data.notes } };
      } catch {
        return { ...carry, advisory: null };
      }
    },
  });

  return createWorkflow({ id: "scenario.qa", inputSchema, outputSchema }).then(checks).then(advise).commit();
}

export async function runQaWorkflow(input: { definition: unknown; trace: TraceCtx }): Promise<QaReport> {
  return runWorkflow({
    name: "scenario.qa",
    agent: "qa",
    trace: input.trace,
    attrs: { prompt_version: QA_PROMPT_VERSION },
    execute: async (spanId) => {
      const workflow = buildQaWorkflow({ trace: { ...input.trace, parentId: spanId } });
      const run = await workflow.createRun();
      return (await run.start({ inputData: { definition: input.definition } })) as unknown as WorkflowRun<QaReport>;
    },
  });
}
