import type { Scenario } from "../sim/definition";
import type { RunState } from "../sim/engine";
import { LlmError, type TraceCtx } from "./gateway";
import { COWORKER_PROMPT_VERSION, buildCoworkerPrompt, scriptedReply } from "./coworker-prompt";
import { deltaQueue, runCoworkerTurn } from "./workflows/coworker";

/**
 * The simulated AI coworker.
 *
 * It is a character in the scenario, including its mistakes. It sees the scenario's public
 * surface and the documents the learner has opened. It never receives claim verdicts, the rubric,
 * endings or consequence rules, so it cannot leak them, and it has no tools: an action it "offers"
 * is attached by the server from the scenario definition and still needs the learner's approval.
 *
 * The turn is a Mastra workflow (`workflows/coworker.ts`). Provider deltas are pushed into the
 * existing NDJSON stream as they arrive, so this remains token-streaming and cancellable.
 */

export { COWORKER_PROMPT_VERSION, buildCoworkerPrompt, scriptedReply };

export type CoworkerReply = {
  mode: "scripted" | "live" | "degraded";
  provider: string;
  cites: string[];
  proposal: { actionId: string; label: string } | null;
  /** Present when a live reply was replaced or interrupted. A recoverable identifier, not provider internals. */
  errorCategory?: string | null;
};

async function* streamWords(text: string): AsyncGenerator<{ delta: string }> {
  for (const word of text.split(/(?<=\s)/)) {
    yield { delta: word };
    await new Promise((r) => setTimeout(r, 12));
  }
}

/**
 * Streams the coworker's reply. With no provider configured it streams the authored reply and
 * says so. If a live call fails it falls back to the authored reply and reports `degraded`, or
 * keeps the partial live text and says the reply was interrupted.
 */
export async function* coworkerReply(args: {
  def: Scenario;
  state: RunState;
  history: { role: "user" | "assistant"; text: string }[];
  userText: string;
  topicIds: string[];
  trace: TraceCtx;
  signal?: AbortSignal;
}): AsyncGenerator<{ delta: string }, CoworkerReply, void> {
  const fallback = scriptedReply(args.def, args.state, args.topicIds, args.userText);
  const queue = deltaQueue();
  let produced = false;

  try {
    const turn = runCoworkerTurn({
      scenario: args.def,
      state: args.state,
      history: args.history,
      userText: args.userText,
      topicIds: args.topicIds,
      trace: args.trace,
      signal: args.signal,
      onDelta: (text) => {
        produced = true;
        queue.push(text);
      },
    }).finally(() => queue.close());

    for await (const delta of queue) yield { delta };
    const reply = await turn;

    if (reply.cancelled) throw new LlmError("cancelled", "The request was cancelled.", false);
    if (reply.guard !== "ok") {
      return { mode: "degraded", provider: "scripted", cites: [], proposal: null, errorCategory: reply.guard };
    }
    return { mode: reply.mode, provider: reply.provider, cites: reply.cites, proposal: reply.proposal, errorCategory: reply.errorCategory };
  } catch (e) {
    if (e instanceof LlmError && e.category === "cancelled") throw e;
    // A workflow bug must not remove the coworker from the simulation.
    if (!produced) yield* streamWords(fallback.text);
    return {
      mode: "degraded",
      provider: "scripted",
      cites: produced ? [] : fallback.cites,
      proposal: null,
      errorCategory: e instanceof LlmError ? e.category : "workflow_failed",
    };
  }
}
