import { randomBytes } from "node:crypto";
import { getDb, schema } from "../db/client";
import { newId } from "../ids";

/**
 * Tracing has two sinks:
 *   1. `trace_spans` in the application database, which powers the AI Operations console and
 *      is subject to the organization's retention setting.
 *   2. OpenTelemetry over OTLP/HTTP, when PHOENIX_COLLECTOR_ENDPOINT is set, so the same spans
 *      appear in Arize Phoenix with OpenInference attribute names.
 *
 * Span attributes are metadata only. Learner free text, prompts and completions are not recorded
 * here; see OBSERVABILITY.md for the redaction rules.
 */

export type SpanKind = "session" | "state" | "llm" | "agent" | "tool" | "evaluation" | "memory" | "retrieval";

export type SpanInput = {
  traceId: string;
  parentId?: string | null;
  orgId?: string | null;
  runId?: string | null;
  scenarioId?: string | null;
  kind: SpanKind;
  name: string;
  agent?: string;
  provider?: string;
  model?: string;
  promptVersion?: string;
  startedAt: Date;
  durationMs: number;
  inputTokens?: number | null;
  outputTokens?: number | null;
  cacheTokens?: number | null;
  costUsd?: number | null;
  costState?: "estimated" | "unknown" | "none";
  retries?: number;
  status: "ok" | "error";
  errorCategory?: string | null;
  attrs?: Record<string, string | number | boolean | null>;
};

export const newTraceId = () => randomBytes(16).toString("hex");

const SENSITIVE = /(rationale|message|prompt|completion|content|text|password|secret|token|api_?key)$/i;

/** Drops attribute keys that could carry learner content or credentials. */
export function redactAttrs(attrs: SpanInput["attrs"] = {}): Record<string, string | number | boolean | null> {
  return Object.fromEntries(Object.entries(attrs).map(([k, v]) => [k, SENSITIVE.test(k) ? "[redacted]" : v]));
}

type OtelTracer = { startSpan: (name: string, opts: object) => { setAttributes: (a: object) => void; setStatus: (s: object) => void; end: (t?: Date) => void } };
let otel: Promise<OtelTracer | null> | undefined;

function otelTracer(): Promise<OtelTracer | null> {
  otel ??= (async () => {
    const endpoint = process.env.PHOENIX_COLLECTOR_ENDPOINT;
    if (!endpoint) return null;
    const [{ BasicTracerProvider, BatchSpanProcessor }, { OTLPTraceExporter }, { resourceFromAttributes }] = await Promise.all([
      import("@opentelemetry/sdk-trace-base"),
      import("@opentelemetry/exporter-trace-otlp-http"),
      import("@opentelemetry/resources"),
    ]);
    const headers = process.env.PHOENIX_API_KEY ? { authorization: `Bearer ${process.env.PHOENIX_API_KEY}` } : undefined;
    const provider = new BasicTracerProvider({
      resource: resourceFromAttributes({ "service.name": "secondlook", "openinference.project.name": process.env.PHOENIX_PROJECT ?? "secondlook" }),
      spanProcessors: [new BatchSpanProcessor(new OTLPTraceExporter({ url: `${endpoint.replace(/\/$/, "")}/v1/traces`, headers }))],
    });
    return provider.getTracer("secondlook") as unknown as OtelTracer;
  })().catch((e) => {
    console.error(JSON.stringify({ level: "error", msg: "otel_init_failed", error: String(e) }));
    return null;
  });
  return otel;
}

const OPENINFERENCE_KIND: Record<SpanKind, string> = {
  session: "CHAIN",
  state: "CHAIN",
  llm: "LLM",
  agent: "AGENT",
  tool: "TOOL",
  evaluation: "EVALUATOR",
  memory: "RETRIEVER",
  retrieval: "RETRIEVER",
};

export async function recordSpan(input: SpanInput): Promise<string> {
  const id = newId("spn");
  const attrs = redactAttrs(input.attrs);
  // Offline tools (prompt evaluations) set TRACE_SINK=off so they never open an application database.
  if (process.env.TRACE_SINK === "off") return id;
  try {
    const db = await getDb();
    await db.insert(schema.traceSpans).values({
      id,
      traceId: input.traceId,
      parentId: input.parentId ?? null,
      orgId: input.orgId ?? null,
      runId: input.runId ?? null,
      scenarioId: input.scenarioId ?? null,
      kind: input.kind,
      name: input.name,
      agent: input.agent ?? null,
      provider: input.provider ?? null,
      model: input.model ?? null,
      promptVersion: input.promptVersion ?? null,
      startedAt: input.startedAt,
      durationMs: Math.max(0, Math.round(input.durationMs)),
      inputTokens: input.inputTokens ?? null,
      outputTokens: input.outputTokens ?? null,
      cacheTokens: input.cacheTokens ?? null,
      costUsd: input.costUsd ?? null,
      costState: input.costState ?? "none",
      retries: input.retries ?? 0,
      status: input.status,
      errorCategory: input.errorCategory ?? null,
      attrs,
    });
  } catch (e) {
    // Observability must never break the learner's session.
    console.error(JSON.stringify({ level: "error", msg: "span_write_failed", traceId: input.traceId, error: String(e) }));
  }

  const tracer = await otelTracer();
  if (tracer) {
    const span = tracer.startSpan(input.name, { startTime: input.startedAt });
    span.setAttributes({
      "openinference.span.kind": OPENINFERENCE_KIND[input.kind],
      "session.id": input.runId ?? undefined,
      "secondlook.org_id": input.orgId ?? undefined,
      "secondlook.trace_id": input.traceId,
      "llm.provider": input.provider,
      "llm.model_name": input.model,
      "llm.token_count.prompt": input.inputTokens ?? undefined,
      "llm.token_count.completion": input.outputTokens ?? undefined,
      "llm.prompt_template.version": input.promptVersion,
      ...attrs,
    });
    span.setStatus({ code: input.status === "ok" ? 1 : 2 });
    span.end(new Date(input.startedAt.getTime() + input.durationMs));
  }
  return id;
}

/** Times `fn` and records a span whether it succeeds or throws. */
export async function withSpan<T>(base: Omit<SpanInput, "startedAt" | "durationMs" | "status">, fn: () => Promise<T>): Promise<T> {
  const startedAt = new Date();
  const t0 = performance.now();
  try {
    const out = await fn();
    await recordSpan({ ...base, startedAt, durationMs: performance.now() - t0, status: "ok" });
    return out;
  } catch (e) {
    await recordSpan({ ...base, startedAt, durationMs: performance.now() - t0, status: "error", errorCategory: (e as Error).name });
    throw e;
  }
}

export function logEvent(level: "info" | "warn" | "error", msg: string, fields: Record<string, unknown> = {}) {
  console[level === "info" ? "log" : level](JSON.stringify({ level, msg, at: new Date().toISOString(), ...fields }));
}
