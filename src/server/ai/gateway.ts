import { and, count, eq, gte } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "../db/client";
import { logEvent, recordSpan } from "../obs/trace";
import { deepseekProvider } from "./providers/deepseek";

/**
 * The single place the application talks to a language model.
 *
 * Responsibilities: request validation, organization quota and per-run budget, circuit breaking,
 * timeout, bounded retry with backoff, rate-limit handling, cancellation, tool-call collection,
 * token accounting, cost estimation, prompt-version tagging and tracing.
 *
 * Provider details stay behind `LlmProvider`; nothing outside src/server/ai knows which vendor is
 * in use. Keys are read from the server environment and never sent to a browser.
 */

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };

export type Usage = { inputTokens: number | null; outputTokens: number | null; cacheTokens: number | null };

/** A function the model may ask for. The gateway only transports the request; `ai/tools.ts` decides what happens. */
export type ToolSpec = { name: string; description: string; parameters: Record<string, unknown> };
export type ToolCall = { id: string; name: string; arguments: string };

export type StreamPart = { delta: string } | { toolCall: ToolCall };
export type ProviderStream = AsyncGenerator<StreamPart, Usage, void>;

export interface LlmProvider {
  id: string;
  model: string;
  stream(req: { messages: ChatMessage[]; maxOutputTokens: number; temperature: number; json: boolean; tools?: ToolSpec[]; signal: AbortSignal }): ProviderStream;
  /** USD per million tokens at the time of the call, or null when pricing is not configured. */
  price(at: Date): { input: number; cachedInput: number; output: number } | null;
}

export type ErrorCategory = "timeout" | "rate_limited" | "auth" | "provider" | "network" | "invalid_response" | "cancelled" | "quota_exceeded" | "budget_exceeded" | "circuit_open";

export class LlmError extends Error {
  constructor(
    public category: ErrorCategory,
    message: string,
    public retryable: boolean,
    public retryAfterMs?: number,
  ) {
    super(message);
    this.name = "LlmError";
  }
}

/** What a person should be told, by category. Never includes provider internals. */
export const ERROR_MESSAGE: Record<ErrorCategory, string> = {
  timeout: "The AI coworker took too long to answer. Your question was recorded; try again.",
  rate_limited: "The AI service is busy. Wait a moment and try again.",
  auth: "The AI service is not configured correctly. An administrator has been shown the details in AI operations.",
  provider: "The AI service returned an error. Your question was recorded; try again.",
  network: "The AI service could not be reached. Your question was recorded; try again.",
  invalid_response: "The AI coworker's answer could not be read. Try again.",
  cancelled: "The reply was stopped.",
  quota_exceeded: "Your organization has reached its AI usage limit for today. The simulation continues; the AI coworker will be available again tomorrow.",
  budget_exceeded: "This session has reached its limit of AI replies. You can still investigate and decide.",
  circuit_open: "The AI service is having repeated problems, so requests are paused briefly. Try again in half a minute.",
};

export type TraceCtx = { traceId: string; orgId: string | null; runId?: string | null; scenarioId?: string | null; parentId?: string | null };

export type GatewayRequest = {
  agent: "coworker" | "coaching" | "authoring" | "qa";
  promptVersion: string;
  messages: ChatMessage[];
  maxOutputTokens?: number;
  temperature?: number;
  json?: boolean;
  tools?: ToolSpec[];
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
  tools: z
    .array(z.object({ name: z.string().regex(/^[a-z_]{2,40}$/), description: z.string().max(400), parameters: z.record(z.string(), z.unknown()) }))
    .max(8)
    .optional(),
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
  breaker = { failures: 0, openUntil: 0 };
}
const provider = () => (override !== undefined ? override : configuredProvider());

export const runtimeMode = (): RuntimeMode => (provider() ? "live" : "scripted");

const num = (name: string, fallback: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};
const timeoutMs = () => num("AI_REQUEST_TIMEOUT_MS", 30_000);
const maxTokens = () => num("AI_MAX_OUTPUT_TOKENS", 700);
const MAX_ATTEMPTS = 3;

/**
 * Circuit breaker, per server process. After `threshold` consecutive calls that failed for
 * reasons a retry did not fix, calls are refused for `cooldown` so a struggling provider is not
 * hammered and learners get a fast, clear answer. Set AI_CIRCUIT_BREAKER=0 to disable.
 */
let breaker = { failures: 0, openUntil: 0 };
const breakerOn = () => process.env.AI_CIRCUIT_BREAKER !== "0";
const BREAKER_THRESHOLD = 5;
const breakerCooldownMs = () => num("AI_CIRCUIT_COOLDOWN_MS", 30_000);
const COUNTS_AGAINST_BREAKER: ErrorCategory[] = ["timeout", "provider", "network", "rate_limited"];

export function circuitState(): { open: boolean; failures: number; retryInMs: number } {
  return { open: Date.now() < breaker.openUntil, failures: breaker.failures, retryInMs: Math.max(0, breaker.openUntil - Date.now()) };
}

/**
 * Limits that protect an organization's spend and a single session from runaway use.
 * Counted from the trace store, so they hold across server instances.
 */
async function enforceLimits(trace: TraceCtx) {
  if (!trace.orgId || process.env.TRACE_SINK === "off") return;
  const db = await getDb();
  const [org] = await db.select({ settings: schema.organizations.settings }).from(schema.organizations).where(eq(schema.organizations.id, trace.orgId));
  const dailyLimit = org?.settings.aiDailyCallLimit ?? num("AI_ORG_DAILY_CALL_LIMIT", 2000);
  const dayStart = new Date();
  dayStart.setUTCHours(0, 0, 0, 0);
  const [today] = await db
    .select({ n: count() })
    .from(schema.traceSpans)
    .where(and(eq(schema.traceSpans.orgId, trace.orgId), eq(schema.traceSpans.kind, "llm"), gte(schema.traceSpans.startedAt, dayStart)));
  if (today.n >= dailyLimit) throw new LlmError("quota_exceeded", `Organization daily limit of ${dailyLimit} model calls reached.`, false);
  if (trace.runId) {
    const perRun = num("AI_MAX_CALLS_PER_RUN", 60);
    const [inRun] = await db
      .select({ n: count() })
      .from(schema.traceSpans)
      .where(and(eq(schema.traceSpans.runId, trace.runId), eq(schema.traceSpans.kind, "llm")));
    if (inRun.n >= perRun) throw new LlmError("budget_exceeded", `Session limit of ${perRun} model calls reached.`, false);
  }
}

function estimateCost(p: LlmProvider, usage: Usage, at: Date): { costUsd: number | null; costState: "estimated" | "unknown" } {
  const price = p.price(at);
  if (!price || usage.inputTokens === null || usage.outputTokens === null) return { costUsd: null, costState: "unknown" };
  const cached = usage.cacheTokens ?? 0;
  const usd = ((usage.inputTokens - cached) * price.input + cached * price.cachedInput + usage.outputTokens * price.output) / 1_000_000;
  return { costUsd: Math.round(usd * 1e6) / 1e6, costState: "estimated" };
}

export type GatewayResult = { text: string; toolCalls: ToolCall[]; provider: string; model: string; usage: Usage; retries: number; spanId: string };

/**
 * Streams a completion. Retries happen only before anything has been yielded, so a caller never
 * sees duplicated text or a tool call twice. Throws LlmError; callers decide what the person sees.
 */
export async function* streamChat(req: GatewayRequest): AsyncGenerator<StreamPart, GatewayResult, void> {
  const p = provider();
  if (!p) throw new LlmError("provider", "No live provider is configured.", false);
  requestSchema.parse(req);

  const startedAt = new Date();
  const t0 = performance.now();
  let retries = 0;
  let text = "";
  const toolCalls: ToolCall[] = [];
  let usage: Usage = { inputTokens: null, outputTokens: null, cacheTokens: null };

  const finish = (status: "ok" | "error", errorCategory?: string) => {
    const cost = status === "ok" ? estimateCost(p, usage, startedAt) : { costUsd: null, costState: "unknown" as const };
    return recordSpan({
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
      attrs: { messages: req.messages.length, output_chars: text.length, json: !!req.json, tools_offered: req.tools?.length ?? 0, tool_calls: toolCalls.length },
    });
  };
  const refuse = async (err: LlmError): Promise<never> => {
    await finish("error", err.category);
    logEvent("warn", "llm_call_refused", { agent: req.agent, category: err.category, traceId: req.trace.traceId });
    throw err;
  };

  if (breakerOn() && Date.now() < breaker.openUntil) await refuse(new LlmError("circuit_open", "Circuit breaker is open.", false, breaker.openUntil - Date.now()));
  try {
    await enforceLimits(req.trace);
  } catch (e) {
    if (e instanceof LlmError) await refuse(e);
    // A failure to read the limits must not take the feature down with it.
    logEvent("warn", "llm_limit_check_failed", { error: String(e) });
  }

  for (let attempt = 1; ; attempt++) {
    const timeout = AbortSignal.timeout(timeoutMs());
    const signal = req.signal ? AbortSignal.any([req.signal, timeout]) : timeout;
    try {
      const stream = p.stream({
        messages: req.messages,
        maxOutputTokens: req.maxOutputTokens ?? maxTokens(),
        temperature: req.temperature ?? 0.3,
        json: !!req.json,
        tools: req.tools,
        signal,
      });
      while (true) {
        const step = await stream.next();
        if (step.done) {
          usage = step.value;
          break;
        }
        if ("delta" in step.value) text += step.value.delta;
        else toolCalls.push(step.value.toolCall);
        yield step.value;
      }
      if (!text.trim() && toolCalls.length === 0) throw new LlmError("invalid_response", "The provider returned an empty response.", true);
      breaker.failures = 0;
      const spanId = await finish("ok");
      return { text, toolCalls, provider: p.id, model: p.model, usage, retries, spanId };
    } catch (raw) {
      const err =
        raw instanceof LlmError
          ? raw
          : req.signal?.aborted
            ? new LlmError("cancelled", "The request was cancelled.", false)
            : timeout.aborted
              ? new LlmError("timeout", `No response within ${timeoutMs()} ms.`, true)
              : new LlmError("network", (raw as Error).message, true);
      const canRetry = err.retryable && attempt < MAX_ATTEMPTS && text === "" && toolCalls.length === 0;
      if (!canRetry) {
        if (breakerOn() && COUNTS_AGAINST_BREAKER.includes(err.category) && ++breaker.failures >= BREAKER_THRESHOLD) {
          breaker = { failures: 0, openUntil: Date.now() + breakerCooldownMs() };
          logEvent("error", "llm_circuit_opened", { provider: p.id, cooldownMs: breakerCooldownMs() });
        }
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

/** Non-streaming call that must return JSON matching `schema`. Invalid output is an error, never repaired silently. */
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
