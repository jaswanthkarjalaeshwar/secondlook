import { z } from "zod";
import { logEvent, recordSpan } from "../obs/trace";
import { deepseekProvider } from "./providers/deepseek";

/**
 * The single place the application talks to a language model.
 *
 * Responsibilities: request validation, timeout, bounded retry with backoff, rate-limit handling,
 * cancellation, token accounting, cost estimation, prompt-version tagging and tracing.
 * Provider SDK details stay behind `LlmProvider`; nothing outside src/server/ai knows which
 * vendor is in use. Keys are read from the server environment and never sent to a browser.
 */

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export type Usage = { inputTokens: number | null; outputTokens: number | null; cacheTokens: number | null };

export type ProviderStream = AsyncGenerator<{ delta: string }, Usage, void>;

export interface LlmProvider {
  id: string;
  model: string;
  stream(req: { messages: ChatMessage[]; maxOutputTokens: number; temperature: number; json: boolean; signal: AbortSignal }): ProviderStream;
  /** USD per million tokens at the time of the call, or null when pricing is not configured. */
  price(at: Date): { input: number; cachedInput: number; output: number } | null;
}

export class LlmError extends Error {
  constructor(
    public category: "timeout" | "rate_limited" | "auth" | "provider" | "network" | "invalid_response" | "cancelled",
    message: string,
    public retryable: boolean,
    public retryAfterMs?: number,
  ) {
    super(message);
    this.name = "LlmError";
  }
}

export type TraceCtx = { traceId: string; orgId: string | null; runId?: string | null; scenarioId?: string | null };

export type GatewayRequest = {
  agent: "coworker" | "coaching" | "authoring" | "qa";
  promptVersion: string;
  messages: ChatMessage[];
  maxOutputTokens?: number;
  temperature?: number;
  json?: boolean;
  signal?: AbortSignal;
  trace: TraceCtx;
};

const requestSchema = z.object({
  agent: z.enum(["coworker", "coaching", "authoring", "qa"]),
  promptVersion: z.string().min(1),
  messages: z
    .array(z.object({ role: z.enum(["system", "user", "assistant"]), content: z.string().min(1).max(60_000) }))
    .min(1)
    .max(60),
});

export type RuntimeMode = "live" | "scripted";

export function configuredProvider(): LlmProvider | null {
  const choice = process.env.AI_PROVIDER ?? (process.env.DEEPSEEK_API_KEY ? "deepseek" : "scripted");
  if (choice === "scripted") return null;
  if (choice === "deepseek") return process.env.DEEPSEEK_API_KEY ? deepseekProvider() : null;
  throw new Error(`Unknown AI_PROVIDER "${choice}". Add an adapter in src/server/ai/providers and register it here.`);
}

/** Test seam: lets provider adapter tests inject a controlled provider. */
let override: LlmProvider | null | undefined;
export function setProviderForTests(p: LlmProvider | null | undefined) {
  override = p;
}
const provider = () => (override !== undefined ? override : configuredProvider());

export const runtimeMode = (): RuntimeMode => (provider() ? "live" : "scripted");

const timeoutMs = () => Number(process.env.AI_REQUEST_TIMEOUT_MS ?? 30_000);
const maxTokens = () => Number(process.env.AI_MAX_OUTPUT_TOKENS ?? 700);
const MAX_ATTEMPTS = 3;

function estimateCost(p: LlmProvider, usage: Usage, at: Date): { costUsd: number | null; costState: "estimated" | "unknown" } {
  const price = p.price(at);
  if (!price || usage.inputTokens === null || usage.outputTokens === null) return { costUsd: null, costState: "unknown" };
  const cached = usage.cacheTokens ?? 0;
  const usd = ((usage.inputTokens - cached) * price.input + cached * price.cachedInput + usage.outputTokens * price.output) / 1_000_000;
  return { costUsd: Math.round(usd * 1e6) / 1e6, costState: "estimated" };
}

export type GatewayResult = { text: string; provider: string; model: string; usage: Usage; retries: number };

/**
 * Streams a completion. Retries happen only before the first token has been yielded, so a
 * caller never sees duplicated text. Throws LlmError; callers decide how to degrade.
 */
export async function* streamChat(req: GatewayRequest): AsyncGenerator<{ delta: string }, GatewayResult, void> {
  const p = provider();
  if (!p) throw new LlmError("provider", "No live provider is configured.", false);
  requestSchema.parse(req);

  const startedAt = new Date();
  const t0 = performance.now();
  let retries = 0;
  let text = "";
  let usage: Usage = { inputTokens: null, outputTokens: null, cacheTokens: null };

  const finish = async (status: "ok" | "error", errorCategory?: string) => {
    const cost = status === "ok" ? estimateCost(p, usage, startedAt) : { costUsd: null, costState: "unknown" as const };
    await recordSpan({
      ...req.trace,
      kind: "llm",
      name: `${req.agent}.completion`,
      agent: req.agent,
      provider: p.id,
      model: p.model,
      promptVersion: req.promptVersion,
      startedAt,
      durationMs: performance.now() - t0,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      cacheTokens: usage.cacheTokens,
      ...cost,
      retries,
      status,
      errorCategory,
      attrs: { messages: req.messages.length, output_chars: text.length, json: !!req.json },
    });
  };

  for (let attempt = 1; ; attempt++) {
    const timeout = AbortSignal.timeout(timeoutMs());
    const signal = req.signal ? AbortSignal.any([req.signal, timeout]) : timeout;
    try {
      const stream = p.stream({ messages: req.messages, maxOutputTokens: req.maxOutputTokens ?? maxTokens(), temperature: req.temperature ?? 0.3, json: !!req.json, signal });
      while (true) {
        const step = await stream.next();
        if (step.done) {
          usage = step.value;
          break;
        }
        text += step.value.delta;
        yield step.value;
      }
      if (!text.trim()) throw new LlmError("invalid_response", "The provider returned an empty response.", true);
      await finish("ok");
      return { text, provider: p.id, model: p.model, usage, retries };
    } catch (raw) {
      const err =
        raw instanceof LlmError
          ? raw
          : req.signal?.aborted
            ? new LlmError("cancelled", "The request was cancelled.", false)
            : timeout.aborted
              ? new LlmError("timeout", `No response within ${timeoutMs()} ms.`, true)
              : new LlmError("network", (raw as Error).message, true);
      const canRetry = err.retryable && attempt < MAX_ATTEMPTS && text === "";
      if (!canRetry) {
        await finish("error", err.category);
        logEvent("warn", "llm_call_failed", { agent: req.agent, provider: p.id, category: err.category, attempt, traceId: req.trace.traceId });
        throw err;
      }
      retries = attempt;
      const backoff = err.retryAfterMs ?? Math.min(4000, 400 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 150);
      await new Promise((r) => setTimeout(r, backoff));
    }
  }
}

/** Non-streaming call that must return JSON matching `schema`. One repair attempt is not made: invalid output is an error. */
export async function completeJson<T>(req: GatewayRequest, schema: z.ZodType<T>): Promise<{ data: T; result: GatewayResult }> {
  const stream = streamChat({ ...req, json: true });
  let step = await stream.next();
  while (!step.done) step = await stream.next();
  const result = step.value;
  let parsed: unknown;
  try {
    parsed = JSON.parse(result.text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new LlmError("invalid_response", "The provider did not return valid JSON.", false);
  }
  const check = schema.safeParse(parsed);
  if (!check.success) throw new LlmError("invalid_response", `Response did not match the expected structure: ${check.error.issues[0]?.message}`, false);
  return { data: check.data, result };
}
