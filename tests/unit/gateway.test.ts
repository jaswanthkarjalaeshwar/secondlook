import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { completeJson, LlmError, setProviderForTests, streamChat, type LlmProvider, type Usage } from "@/server/ai/gateway";
import { deepseekProvider } from "@/server/ai/providers/deepseek";
import { redactAttrs } from "@/server/obs/trace";

// Spans are written to the database in the app; here the sink is replaced so the gateway is tested alone.
const spans: Record<string, unknown>[] = [];
vi.mock("@/server/obs/trace", async (orig) => ({
  ...(await orig<typeof import("@/server/obs/trace")>()),
  recordSpan: async (s: Record<string, unknown>) => void spans.push(s),
  logEvent: () => {},
}));

const usage: Usage = { inputTokens: 1000, outputTokens: 200, cacheTokens: 0 };
const trace = { traceId: "t".repeat(32), orgId: "org_test" };
const req = { agent: "coworker" as const, promptVersion: "test/v1", messages: [{ role: "user" as const, content: "hello" }], trace };

function fake(
  script: (attempt: number, signal: AbortSignal) => AsyncGenerator<{ delta: string }, Usage, void>,
  price: ReturnType<LlmProvider["price"]> = { input: 1, cachedInput: 0.1, output: 2 },
): LlmProvider {
  let attempt = 0;
  return { id: "fake", model: "fake-1", price: () => price, stream: ({ signal }) => script(++attempt, signal) };
}
async function drain(gen: ReturnType<typeof streamChat>) {
  let out = "";
  let step = await gen.next();
  while (!step.done) {
    if ("delta" in step.value) out += step.value.delta;
    step = await gen.next();
  }
  return { out, result: step.value };
}

beforeAll(() => vi.spyOn(Math, "random").mockReturnValue(0));
afterEach(() => {
  setProviderForTests(undefined);
  spans.length = 0;
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("LLM gateway", () => {
  it("streams text and records tokens, estimated cost and prompt version", async () => {
    setProviderForTests(
      fake(async function* () {
        yield { delta: "Hel" };
        yield { delta: "lo" };
        return usage;
      }),
    );
    const { out, result } = await drain(streamChat(req));
    expect(out).toBe("Hello");
    expect(result.usage).toEqual(usage);
    expect(spans[0]).toMatchObject({
      kind: "llm",
      provider: "fake",
      model: "fake-1",
      promptVersion: "test/v1",
      inputTokens: 1000,
      outputTokens: 200,
      costState: "estimated",
      status: "ok",
      retries: 0,
    });
    expect(spans[0].costUsd).toBeCloseTo((1000 * 1 + 200 * 2) / 1e6, 8);
  });

  it("reports cost as unknown when no price is configured", async () => {
    setProviderForTests(
      fake(async function* () {
        yield { delta: "x" };
        return usage;
      }, null),
    );
    await drain(streamChat(req));
    expect(spans[0]).toMatchObject({ costUsd: null, costState: "unknown" });
  });

  it("retries a rate-limited call with backoff and then succeeds", async () => {
    setProviderForTests(
      fake(async function* (attempt) {
        if (attempt === 1) throw new LlmError("rate_limited", "slow down", true, 5);
        yield { delta: "ok" };
        return usage;
      }),
    );
    const { out, result } = await drain(streamChat(req));
    expect(out).toBe("ok");
    expect(result.retries).toBe(1);
    expect(spans[0]).toMatchObject({ retries: 1, status: "ok" });
  });

  it("gives up after a bounded number of attempts and records the error category", async () => {
    let attempts = 0;
    setProviderForTests(
      fake(async function* () {
        attempts++;
        throw new LlmError("provider", "HTTP 503", true, 1);
      }),
    );
    await expect(drain(streamChat(req))).rejects.toMatchObject({ category: "provider" });
    expect(attempts).toBe(3);
    expect(spans[0]).toMatchObject({ status: "error", errorCategory: "provider" });
  });

  it("does not retry authentication failures", async () => {
    let attempts = 0;
    setProviderForTests(
      fake(async function* () {
        attempts++;
        throw new LlmError("auth", "bad key", false);
      }),
    );
    await expect(drain(streamChat(req))).rejects.toMatchObject({ category: "auth" });
    expect(attempts).toBe(1);
  });

  it("never retries once text has been shown, so output is not duplicated", async () => {
    let attempts = 0;
    setProviderForTests(
      fake(async function* () {
        attempts++;
        yield { delta: "partial" };
        throw new LlmError("network", "reset", true);
      }),
    );
    await expect(drain(streamChat(req))).rejects.toMatchObject({ category: "network" });
    expect(attempts).toBe(1);
  });

  it("times out a provider that never answers", async () => {
    vi.stubEnv("AI_REQUEST_TIMEOUT_MS", "30");
    setProviderForTests(
      fake(async function* (_a, signal) {
        await new Promise((_r, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
        return usage;
      }),
    );
    await expect(drain(streamChat(req))).rejects.toMatchObject({ category: "timeout" });
  });

  it("honours cancellation from the caller without retrying", async () => {
    const controller = new AbortController();
    let attempts = 0;
    setProviderForTests(
      fake(async function* (_a, signal) {
        attempts++;
        controller.abort();
        await new Promise((_r, reject) => (signal.aborted ? reject(new Error("aborted")) : signal.addEventListener("abort", () => reject(new Error("aborted")))));
        return usage;
      }),
    );
    await expect(drain(streamChat({ ...req, signal: controller.signal }))).rejects.toMatchObject({ category: "cancelled" });
    expect(attempts).toBe(1);
  });

  it("rejects malformed requests before calling the provider", async () => {
    const stream = vi.fn();
    setProviderForTests({ id: "fake", model: "m", price: () => null, stream });
    await expect(drain(streamChat({ ...req, messages: [] }))).rejects.toThrow();
    expect(stream).not.toHaveBeenCalled();
  });

  it("validates structured output and refuses anything that does not match", async () => {
    const schema = z.object({ notes: z.array(z.string()) });
    setProviderForTests(
      fake(async function* () {
        yield { delta: '{"notes":["a"]}' };
        return usage;
      }),
    );
    expect((await completeJson(req, schema)).data).toEqual({ notes: ["a"] });
    setProviderForTests(
      fake(async function* () {
        yield { delta: '{"notes":"not a list"}' };
        return usage;
      }),
    );
    await expect(completeJson(req, schema)).rejects.toMatchObject({ category: "invalid_response" });
    setProviderForTests(
      fake(async function* () {
        yield { delta: "Sure! Here you go" };
        return usage;
      }),
    );
    await expect(completeJson(req, schema)).rejects.toMatchObject({ category: "invalid_response" });
  });
});

describe("DeepSeek adapter", () => {
  const sse = (lines: string[]) =>
    new Response(
      new ReadableStream({
        start(c) {
          for (const l of lines) c.enqueue(new TextEncoder().encode(l));
          c.close();
        },
      }),
      { status: 200 },
    );

  it("parses streamed deltas and usage, and sends the configured model with thinking disabled", async () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "test-key");
    vi.stubEnv("DEEPSEEK_MODEL", "deepseek-flash");
    const fetchMock = vi.fn(async () =>
      sse([
        'data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n',
        'data: {"choices":[{"delta":{"content":" there"}}]}\n',
        '\ndata: {"choices":[],"usage":{"prompt_tokens":12,"completion_tokens":3,"prompt_cache_hit_tokens":4}}\n\ndata: [DONE]\n\n',
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);
    const p = deepseekProvider();
    const gen = p.stream({ messages: [{ role: "user", content: "x" }], maxOutputTokens: 50, temperature: 0, json: false, signal: new AbortController().signal });
    let text = "";
    let step = await gen.next();
    while (!step.done) {
      if ("delta" in step.value) text += step.value.delta;
      step = await gen.next();
    }
    expect(text).toBe("Hi there");
    expect(step.value).toEqual({ inputTokens: 12, outputTokens: 3, cacheTokens: 4 });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.deepseek.com/chat/completions");
    expect(JSON.parse(init.body as string)).toMatchObject({ model: "deepseek-flash", stream: true, thinking: { type: "disabled" } });
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer test-key");
  });

  it.each([
    [429, "rate_limited", true],
    [401, "auth", false],
    [503, "provider", true],
    [400, "provider", false],
  ] as const)("maps HTTP %i to %s", async (status, category, retryable) => {
    vi.stubEnv("DEEPSEEK_API_KEY", "k");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status })),
    );
    const gen = deepseekProvider().stream({ messages: [{ role: "user", content: "x" }], maxOutputTokens: 5, temperature: 0, json: false, signal: new AbortController().signal });
    await expect(gen.next()).rejects.toMatchObject({ category, retryable });
  });

  it("prices off-peak hours at half the peak rate and admits when it has no price", () => {
    vi.stubEnv("DEEPSEEK_API_KEY", "k");
    vi.stubEnv("DEEPSEEK_MODEL", "deepseek-flash");
    const p = deepseekProvider();
    expect(p.price(new Date("2026-03-03T07:00:00Z"))!.input).toBeCloseTo(0.3);
    expect(p.price(new Date("2026-03-07T07:00:00Z"))!.input).toBeCloseTo(0.15);
    vi.stubEnv("DEEPSEEK_MODEL", "some-future-model");
    expect(deepseekProvider().price(new Date())).toBeNull();
  });
});

describe("trace redaction", () => {
  it("strips attributes that could carry learner text or credentials", () => {
    expect(redactAttrs({ step: 3, rationale: "my private reasoning", user_message: "hello", api_key: "sk-123", scenario_key: "x" })).toEqual({
      step: 3,
      rationale: "[redacted]",
      user_message: "[redacted]",
      api_key: "[redacted]",
      scenario_key: "x",
    });
  });
});
