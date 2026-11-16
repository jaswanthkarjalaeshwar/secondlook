import { startObservedSpan } from "../../obs/trace";
import type { TraceCtx } from "../gateway";

/**
 * Shared plumbing for the four bounded Mastra workflows.
 *
 * A workflow owns typed steps and intermediate state; it never owns authority. Every step that
 * talks to a model does so through `gateway.ts`, and every step has a deterministic result, so
 * the feature still works with no provider configured. `execute` receives the workflow span id
 * so model, tool and memory spans can be recorded as its children.
 */
export class WorkflowError extends Error {
  constructor(
    public workflow: string,
    public category: "workflow_failed" | "workflow_suspended",
    message: string,
  ) {
    super(message);
    this.name = "WorkflowError";
  }
}

export type WorkflowRun<T> = { status: string; result?: T; error?: unknown };

export async function runWorkflow<T>(args: {
  name: string;
  agent: "coworker" | "coaching" | "authoring" | "qa";
  trace: TraceCtx;
  execute: (spanId: string) => Promise<WorkflowRun<T>>;
  attrs?: Record<string, string | number | boolean | null>;
}): Promise<T> {
  const span = await startObservedSpan({
    traceId: args.trace.traceId,
    parentId: args.trace.parentId,
    orgId: args.trace.orgId,
    runId: args.trace.runId,
    scenarioId: args.trace.scenarioId,
    kind: "workflow",
    name: args.name,
    agent: args.agent,
    attrs: args.attrs,
  });

  let run: WorkflowRun<T>;
  try {
    run = await args.execute(span.id);
  } catch (e) {
    const category = (e as { category?: string }).category ?? (e as Error).name;
    await span.end({ status: "error", errorCategory: category });
    throw e;
  }

  if (run.status !== "success") {
    // Do not copy a provider error message into an exception a learner could see.
    const errorName = run.error instanceof Error ? run.error.name : "unknown";
    await span.end({ status: "error", errorCategory: run.status === "suspended" ? "workflow_suspended" : "workflow_failed" });
    throw new WorkflowError(args.name, run.status === "suspended" ? "workflow_suspended" : "workflow_failed", `The ${args.name} workflow did not complete (${errorName}).`);
  }
  if (run.result === undefined) {
    await span.end({ status: "error", errorCategory: "workflow_failed" });
    throw new WorkflowError(args.name, "workflow_failed", `The ${args.name} workflow returned no result.`);
  }
  await span.end({ status: "ok" });
  return run.result;
}
