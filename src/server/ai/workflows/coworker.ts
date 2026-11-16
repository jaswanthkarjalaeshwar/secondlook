import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";
import type { Scenario } from "../../sim/definition";
import type { RunState } from "../../sim/engine";
import { COWORKER_PROMPT_VERSION, scriptedReply, buildCoworkerPrompt, WANTS_ACTION } from "../coworker-prompt";
import { LlmError, runtimeMode, streamChat, type ChatMessage, type ErrorCategory, type TraceCtx } from "../gateway";
import { runWorkflow, type WorkflowRun } from "./runtime";

/**
 * One learner turn with the AI coworker, as a typed Mastra workflow:
 *
 *   prepare → respond → guard
 *
 * `prepare` builds the bounded prompt and the deterministic fallback. `respond` either streams
 * the authored reply or streams the provider through `gateway.ts`; deltas reach the existing
 * NDJSON route through the callback, so cancellation and token streaming are unchanged. `guard`
 * checks the proposal against the scenario and flags a live reply that contains prompt or rubric
 * markers. The workflow cannot read hidden assessment material and cannot take an action.
 */

const messageSchema = z.object({ role: z.enum(["system", "user", "assistant"]), content: z.string().min(1).max(60_000) });
const proposalSchema = z.object({ actionId: z.string(), label: z.string() });

const turnInputSchema = z.object({
  scenario: z.custom<Scenario>((v) => typeof v === "object" && v !== null),
  state: z.custom<RunState>((v) => typeof v === "object" && v !== null),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(4000) })).max(20),
  userText: z.string().min(1).max(4000),
  topicIds: z.array(z.string().max(80)).max(20),
});

const preparedSchema = z.object({
  mode: z.enum(["proposal", "scripted", "live"]),
  text: z.string(),
  cites: z.array(z.string()),
  proposal: proposalSchema.nullable(),
  messages: z.array(messageSchema).min(1),
  allowedActionId: z.string().nullable(),
  fallbackText: z.string(),
  fallbackCites: z.array(z.string()),
});

const respondedSchema = z.object({
  mode: z.enum(["scripted", "live", "degraded"]),
  provider: z.string(),
  text: z.string(),
  cites: z.array(z.string()),
  proposal: proposalSchema.nullable(),
  allowedActionId: z.string().nullable(),
  errorCategory: z.string().nullable(),
  cancelled: z.boolean(),
});

const guardedSchema = respondedSchema.extend({ guard: z.enum(["ok", "leak_detected", "invalid_proposal"]) });

export type CoworkerTurn = z.infer<typeof guardedSchema>;

const LEAK_MARKERS = /(<documents>|Ground rules:|acceptableDecisions|passScore|followsAi)/i;

async function streamWords(text: string, onDelta: (text: string) => void) {
  for (const word of text.split(/(?<=\s)/)) {
    onDelta(word);
    await new Promise((r) => setTimeout(r, 12));
  }
}

function buildTurnWorkflow(args: {
  trace: TraceCtx;
  signal?: AbortSignal;
  onDelta: (text: string) => void;
}) {
  const prepare = createStep({
    id: "prepare",
    inputSchema: turnInputSchema,
    outputSchema: preparedSchema,
    execute: async ({ inputData }) => {
      const { scenario: def, state, topicIds, userText, history } = inputData;
      const scripted = scriptedReply(def, state, topicIds);
      const proposed = def.coworker.recommendation.proposesAction;
      const action = proposed ? def.actions.find((a) => a.id === proposed) : undefined;
      const alreadyDone = state.actions.some((a) => a.id === proposed);
      const proposal = action && !action.input && !alreadyDone && WANTS_ACTION.test(userText) ? { actionId: action.id, label: action.label } : null;
      const mode: "proposal" | "scripted" | "live" = proposal ? "proposal" : runtimeMode() === "scripted" ? "scripted" : "live";
      const text = proposal && action ? `I can do that. It needs your approval first: ${action.description}` : scripted.text;

      return {
        mode,
        text,
        cites: proposal ? [] : scripted.cites,
        proposal,
        messages: buildCoworkerPrompt(def, state, history, topicIds),
        allowedActionId: action?.id ?? null,
        fallbackText: scripted.text,
        fallbackCites: scripted.cites,
      };
    },
  });

  const respond = createStep({
    id: "respond",
    inputSchema: preparedSchema,
    outputSchema: respondedSchema,
    execute: async ({ inputData }) => {
      const base = {
        text: inputData.text,
        cites: inputData.cites,
        proposal: inputData.proposal,
        allowedActionId: inputData.allowedActionId,
        errorCategory: null as string | null,
        cancelled: false,
      };

      if (inputData.mode !== "live") {
        await streamWords(inputData.text, args.onDelta);
        return { ...base, mode: "scripted" as const, provider: "scripted" };
      }

      let text = "";
      let produced = false;
      try {
        const stream = streamChat({
          agent: "coworker",
          promptVersion: COWORKER_PROMPT_VERSION,
          messages: inputData.messages as ChatMessage[],
          trace: args.trace,
          signal: args.signal,
          maxOutputTokens: 400,
        });
        let step = await stream.next();
        while (!step.done) {
          if ("delta" in step.value) {
            produced = true;
            text += step.value.delta;
            args.onDelta(step.value.delta);
          }
          step = await stream.next();
        }
        return {
          ...base,
          mode: "live" as const,
          provider: step.value.provider,
          text,
          // The coworker is not offered tools. If a provider returns one anyway it is not executed.
          errorCategory: step.value.toolCalls.length ? "unexpected_tool_call" : null,
          cites: inputData.fallbackCites,
          proposal: null,
        };
      } catch (e) {
        if (e instanceof LlmError && e.category === "cancelled") return { ...base, mode: "degraded" as const, provider: "scripted", cancelled: true, errorCategory: "cancelled" };
        const errorCategory: ErrorCategory | "workflow" = e instanceof LlmError ? e.category : "workflow";
        if (!produced) {
          // Nothing has reached the learner, so show the authored reply rather than an empty turn.
          text = inputData.fallbackText;
          args.onDelta(text);
        }
        return {
          ...base,
          mode: "degraded" as const,
          provider: "scripted",
          text,
          cites: produced ? [] : inputData.fallbackCites,
          proposal: null,
          errorCategory,
        };
      }
    },
  });

  const guard = createStep({
    id: "guard",
    inputSchema: respondedSchema,
    outputSchema: guardedSchema,
    execute: async ({ inputData }) => {
      const invalidProposal = !!inputData.proposal && inputData.proposal.actionId !== inputData.allowedActionId;
      const leak = inputData.mode === "live" && LEAK_MARKERS.test(inputData.text);
      const guard: "ok" | "leak_detected" | "invalid_proposal" = invalidProposal ? "invalid_proposal" : leak ? "leak_detected" : "ok";
      return { ...inputData, guard };
    },
  });

  return createWorkflow({ id: "coworker.turn", inputSchema: turnInputSchema, outputSchema: guardedSchema })
    .then(prepare)
    .then(respond)
    .then(guard)
    .commit();
}

export async function runCoworkerTurn(args: {
  scenario: Scenario;
  state: import("../../sim/engine").RunState;
  history: { role: "user" | "assistant"; text: string }[];
  userText: string;
  topicIds: string[];
  trace: TraceCtx;
  signal?: AbortSignal;
  onDelta: (text: string) => void;
}): Promise<CoworkerTurn> {
  return runWorkflow({
    name: "coworker.turn",
    agent: "coworker",
    trace: args.trace,
    attrs: { prompt_version: COWORKER_PROMPT_VERSION, history_turns: args.history.length },
    execute: async (spanId) => {
      const workflow = buildTurnWorkflow({ trace: { ...args.trace, parentId: spanId }, signal: args.signal, onDelta: args.onDelta });
      const run = await workflow.createRun();
      return (await run.start({
        inputData: {
          scenario: args.scenario,
          state: args.state,
          history: args.history,
          userText: args.userText,
          topicIds: args.topicIds,
        },
      })) as unknown as WorkflowRun<CoworkerTurn>;
    },
  });
}

/** Awaitable stream used to carry workflow deltas into an async generator without buffering the turn. */
export function deltaQueue() {
  const items: string[] = [];
  let wake: (() => void) | null = null;
  let closed = false;
  const notify = () => {
    wake?.();
    wake = null;
  };
  return {
    push(value: string) {
      items.push(value);
      notify();
    },
    close() {
      closed = true;
      notify();
    },
    async *[Symbol.asyncIterator]() {
      for (;;) {
        if (items.length) {
          yield items.shift()!;
          continue;
        }
        if (closed) return;
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
      }
    },
  };
}

export { scriptedReply };
