import { context as otelContext, SpanStatusCode, TraceFlags, trace as otelTrace, type Span, type Tracer } from "@opentelemetry/api";
import { createHash, randomBytes } from "node:crypto";
import { getDb, schema } from "../db/client";
import { newId } from "../ids";

/**
 * Tracing has two sinks:
 *   1. `trace_spans` in the application database, which powers the AI Operations console and
 *      is subject to the organization's retention setting.
 *   2. OpenTelemetry over OTLP/HTTP, when PHOENIX_COLLECTOR_ENDPOINT is set, so the same spans
 *      appear in Arize Phoenix with OpenInference attribute names.
 *
 * Every OTel span inherits the application `trace_id`, so a session can be opened in Phoenix by
 * the id stored on the run. Spans that are started with `startObservedSpan` also parent real OTel
 * child spans, which gives Phoenix the workflow → model → tool hierarchy. Older post-hoc spans
 * still share the trace id but hang from a synthetic root.
 *
 * Span attributes are metadata only. Learner free text, prompts, tool arguments and completions
 * are not recorded here; see OBSERVABILITY.md for the redaction rules.
 */

export type SpanKind = "session" | "state" | "llm" | "agent" | "workflow" | "tool" | "evaluation" | "memory" | "retrieval";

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

type Attrs = NonNullable<SpanInput["attrs"]>;

export const newTraceId = () => randomBytes(16).toString("hex");

/**
 * Drop attribute keys that could carry learner content, tool input/output or credentials.
 * Counts and identifiers are allowed; the values of content-shaped keys never are.
 */
const SENSITIVE =
  /(rationale|message|prompt|completion|content|text|password|secret|token|api_?key|query|args|arguments|body|document|documents|transcript|answer|response|reasoning|email|address|phone|payload|input_text|output_text)$/i;

export function redactAttrs(attrs: Attrs = {}): Record<string, string | number | boolean | null> {
  return Object.fromEntries(Object.entries(attrs).map(([k, v]) => [k, SENSITIVE.test(k) ? "[redacted]" : v]));
}

let otel: Promise<Tracer | null> | undefined;

function otelTracer(): Promise<Tracer | null> {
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
    return provider.getTracer("secondlook");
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
  workflow: "CHAIN",
  tool: "TOOL",
  evaluation: "EVALUATOR",
  memory: "RETRIEVER",
  retrieval: "RETRIEVER",
};

/** OTel requires 32 hex characters for a trace id and 16 for a span id. Derive stable ones. */
const hex32 = (id: string) => (/^[0-9a-f]{32}$/i.test(id) ? id.toLowerCase() : createHash("sha256").update(id).digest("hex"));
const hex16 = (id: string) => {
  const span = createHash("sha256").update(id).digest("hex").slice(0, 16);
  return span === "0000000000000000" ? "0000000000000001" : span;
};

/**
 * Real OTel spans, keyed by application span id, for the few spans that are started at the
 * beginning of an operation instead of recorded after it. Entries expire so a long-lived process
 * does not accumulate them.
 */
const activeOtel = new Map<string, { span: Span; at: number }>();
const ACTIVE_TTL_MS = 5 * 60_000;
function rememberSpan(id: string, span: Span) {
  const now = Date.now();
  for (const [key, value] of activeOtel) if (now - value.at > ACTIVE_TTL_MS) activeOtel.delete(key);
  activeOtel.set(id, { span, at: now });
}

/**
 * A parent context for an OTel span. A live application span is used when there is one, so
 * workflow → model → tool nesting survives. Otherwise a synthetic remote parent carries the
 * application trace id, which still groups every span in Phoenix by the id on the run.
 */
function parentContext(traceId: string, parentId?: string | null) {
  const active = parentId ? activeOtel.get(parentId)?.span : undefined;
  if (active) return otelTrace.setSpan(otelContext.active(), active);
  const parentSpanId = parentId ? hex16(parentId) : "0000000000000001";
  return otelTrace.setSpanContext(otelContext.active(), {
    traceId: hex32(traceId),
    spanId: parentSpanId,
    traceFlags: TraceFlags.SAMPLED,
    isRemote: !parentId,
  });
}

function otelAttributes(input: Omit<SpanInput, "startedAt" | "durationMs">, id: string, attrs: Attrs) {
  const values: Record<string, string | number | boolean> = {
    "openinference.span.kind": OPENINFERENCE_KIND[input.kind],
    "secondlook.span_id": id,
    "secondlook.trace_id": input.traceId,
    "secondlook.kind": input.kind,
    "secondlook.status": input.status,
  };
  if (input.parentId) values["secondlook.parent_id"] = input.parentId;
  if (input.orgId) values["secondlook.org_id"] = input.orgId;
  if (input.runId) values["session.id"] = input.runId;
  if (input.scenarioId) values["secondlook.scenario_id"] = input.scenarioId;
  if (input.agent) values["secondlook.agent"] = input.agent;
  if (input.provider) values["llm.provider"] = input.provider;
  if (input.model) values["llm.model_name"] = input.model;
  if (input.promptVersion) values["llm.prompt_template.version"] = input.promptVersion;
  if (input.inputTokens !== null && input.inputTokens !== undefined) values["llm.token_count.prompt"] = input.inputTokens;
  if (input.outputTokens !== null && input.outputTokens !== undefined) values["llm.token_count.completion"] = input.outputTokens;
  if (input.cacheTokens !== null && input.cacheTokens !== undefined) values["llm.token_count.cached"] = input.cacheTokens;
  if (input.costUsd !== null && input.costUsd !== undefined) values["llm.cost_usd"] = input.costUsd;
  if (input.costState) values["llm.cost_state"] = input.costState;
  if (input.retries) values["secondlook.retries"] = input.retries;
  if (input.errorCategory) values["secondlook.error_category"] = input.errorCategory;
  for (const [key, value] of Object.entries(attrs)) if (value !== null) values[key] = value;
  return values;
}

function applyOtel(span: Span, input: Omit<SpanInput, "startedAt" | "durationMs">, id: string, attrs: Attrs) {
  span.setAttributes(otelAttributes(input, id, attrs));
  span.setStatus(
    input.status === "ok"
      ? { code: SpanStatusCode.OK }
      : { code: SpanStatusCode.ERROR, message: input.errorCategory ? `error: ${input.errorCategory}` : "error" },
  );
}

async function writeRow(id: string, input: SpanInput, attrs: Attrs) {
  // Offline tools (prompt evaluations) set TRACE_SINK=off so they never open an application database.
  if (process.env.TRACE_SINK === "off") return;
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
}

export async function recordSpan(input: SpanInput): Promise<string> {
  const id = newId("spn");
  const attrs = redactAttrs(input.attrs);
  await writeRow(id, input, attrs);

  const tracer = await otelTracer();
  if (tracer) {
    const span = tracer.startSpan(input.name, { startTime: input.startedAt }, parentContext(input.traceId, input.parentId));
    applyOtel(span, input, id, attrs);
    span.end(new Date(input.startedAt.getTime() + input.durationMs));
  }
  return id;
}

export type ObservedSpan = {
  id: string;
  end: (result: {
    status: "ok" | "error";
    errorCategory?: string | null;
    attrs?: Attrs;
    inputTokens?: number | null;
    outputTokens?: number | null;
    cacheTokens?: number | null;
    costUsd?: number | null;
    costState?: "estimated" | "unknown" | "none";
    retries?: number;
  }) => Promise<void>;
};

/**
 * Starts an OTel span at the beginning of an operation and writes the database row when it
 * ends. Use this for operations that own children (workflows, tools, memory reads), so Phoenix
 * shows the real hierarchy. The returned span id can be passed as `parentId` to the children.
 */
export async function startObservedSpan(base: Omit<SpanInput, "startedAt" | "durationMs" | "status">): Promise<ObservedSpan> {
  const id = newId("spn");
  const startedAt = new Date();
  const t0 = performance.now();
  const tracer = await otelTracer();
  const span = tracer?.startSpan(base.name, { startTime: startedAt }, parentContext(base.traceId, base.parentId));
  if (span) rememberSpan(id, span);

  let finished = false;
  return {
    id,
    async end(result) {
      if (finished) return;
      finished = true;
      const input: SpanInput = {
        ...base,
        startedAt,
        durationMs: performance.now() - t0,
        status: result.status,
        errorCategory: result.errorCategory ?? null,
        inputTokens: result.inputTokens ?? base.inputTokens,
        outputTokens: result.outputTokens ?? base.outputTokens,
        cacheTokens: result.cacheTokens ?? base.cacheTokens,
        costUsd: result.costUsd ?? base.costUsd,
        costState: result.costState ?? base.costState,
        retries: result.retries ?? base.retries,
        attrs: { ...base.attrs, ...result.attrs },
      };
      await writeRow(id, input, redactAttrs(input.attrs));
      if (span) {
        applyOtel(span, input, id, redactAttrs(input.attrs));
        span.end();
      }
    },
  };
}

/** Times `fn` and records a span whether it succeeds or throws. */
export async function withSpan<T>(base: Omit<SpanInput, "startedAt" | "durationMs" | "status">, fn: () => Promise<T>): Promise<T> {
  const observed = await startObservedSpan(base);
  try {
    const out = await fn();
    await observed.end({ status: "ok" });
    return out;
  } catch (e) {
    const category = (e as { category?: string }).category ?? (e as Error).name;
    await observed.end({ status: "error", errorCategory: category });
    throw e;
  }
}

export function logEvent(level: "info" | "warn" | "error", msg: string, fields: Record<string, unknown> = {}) {
  console[level === "info" ? "log" : level](JSON.stringify({ level, msg, at: new Date().toISOString(), ...fields }));
}
