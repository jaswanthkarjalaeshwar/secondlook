import { LlmError, type LlmProvider, type Usage } from "../gateway";

/**
 * DeepSeek adapter (OpenAI-compatible chat completions over fetch; no SDK dependency).
 * Endpoint, model and prices are configuration. Reference: https://api-docs.deepseek.com/
 */

/** USD per million tokens, peak rate, as published when this adapter was written. Override with env. */
const DEFAULT_PRICES: Record<string, { input: number; cachedInput: number; output: number }> = {
  "deepseek-flash": { input: 0.3, cachedInput: 0.006, output: 1.2 },
  "deepseek-v4-pro": { input: 1.32, cachedInput: 0.044, output: 3.96 },
};

/** DeepSeek bills half price off-peak. Public holidays are not modelled, which is one reason cost is "estimated". */
function isPeak(at: Date): boolean {
  const day = at.getUTCDay();
  const h = at.getUTCHours();
  return day >= 1 && day <= 5 && ((h >= 1 && h < 4) || (h >= 6 && h < 10));
}

export function deepseekProvider(): LlmProvider {
  const base = (process.env.DEEPSEEK_BASE_URL ?? "https://api.deepseek.com").replace(/\/$/, "");
  const model = process.env.DEEPSEEK_MODEL ?? "deepseek-flash";
  const key = process.env.DEEPSEEK_API_KEY ?? "";
  const thinking = process.env.DEEPSEEK_THINKING === "enabled" ? "enabled" : "disabled";

  return {
    id: "deepseek",
    model,
    price(at) {
      const env =
        process.env.AI_PRICE_INPUT_PER_MTOK && process.env.AI_PRICE_OUTPUT_PER_MTOK
          ? {
              input: Number(process.env.AI_PRICE_INPUT_PER_MTOK),
              cachedInput: Number(process.env.AI_PRICE_CACHED_INPUT_PER_MTOK ?? process.env.AI_PRICE_INPUT_PER_MTOK),
              output: Number(process.env.AI_PRICE_OUTPUT_PER_MTOK),
            }
          : null;
      if (env) return env;
      const peak = DEFAULT_PRICES[model];
      if (!peak) return null;
      const f = isPeak(at) ? 1 : 0.5;
      return { input: peak.input * f, cachedInput: peak.cachedInput * f, output: peak.output * f };
    },
    async *stream({ messages, maxOutputTokens, temperature, json, tools, signal }) {
      const res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model,
          messages,
          stream: true,
          stream_options: { include_usage: true },
          max_tokens: maxOutputTokens,
          temperature,
          thinking: { type: thinking },
          ...(json ? { response_format: { type: "json_object" } } : {}),
          ...(tools?.length ? { tools: tools.map((t) => ({ type: "function", function: t })) } : {}),
        }),
      });

      if (!res.ok || !res.body) {
        const retryAfter = Number(res.headers.get("retry-after"));
        const retryAfterMs = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, 8000) : undefined;
        if (res.status === 429) throw new LlmError("rate_limited", "The provider is rate limiting requests.", true, retryAfterMs);
        if (res.status === 401 || res.status === 403) throw new LlmError("auth", "The provider rejected the API key.", false);
        throw new LlmError("provider", `Provider returned HTTP ${res.status}.`, res.status >= 500);
      }

      const usage: Usage = { inputTokens: null, outputTokens: null, cacheTokens: null };
      // Tool calls arrive in fragments keyed by index; they are assembled here and emitted whole once the stream ends.
      const pending = new Map<number, { id: string; name: string; arguments: string }>();
      const flushTools = function* () {
        for (const call of pending.values()) if (call.name) yield { toolCall: call };
        pending.clear();
      };
      const decoder = new TextDecoder();
      let buffer = "";
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(chunk, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          if (data === "[DONE]") {
            yield* flushTools();
            return usage;
          }
          let event: {
            choices?: { delta?: { content?: string; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[] } }[];
            usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_cache_hit_tokens?: number };
          };
          try {
            event = JSON.parse(data);
          } catch {
            continue;
          }
          if (event.usage) {
            usage.inputTokens = event.usage.prompt_tokens ?? null;
            usage.outputTokens = event.usage.completion_tokens ?? null;
            usage.cacheTokens = event.usage.prompt_cache_hit_tokens ?? null;
          }
          for (const part of event.choices?.[0]?.delta?.tool_calls ?? []) {
            const call = pending.get(part.index ?? 0) ?? { id: "", name: "", arguments: "" };
            call.id ||= part.id ?? "";
            call.name ||= part.function?.name ?? "";
            call.arguments += part.function?.arguments ?? "";
            pending.set(part.index ?? 0, call);
          }
          const delta = event.choices?.[0]?.delta?.content;
          if (delta) yield { delta };
        }
      }
      yield* flushTools();
      return usage;
    },
  };
}
