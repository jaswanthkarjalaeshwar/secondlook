/**
 * Promptfoo custom provider. It builds the real coworker prompt for a seed scenario and sends it
 * through the application's own gateway, so the evaluation exercises the shipped prompt and
 * provider code, not a copy of them.
 *
 * With no DEEPSEEK_API_KEY it returns the authored scripted reply, which lets the suite run in CI
 * as a regression test of the scenario content and the prompt's information boundary.
 */
import { buildCoworkerPrompt, COWORKER_PROMPT_VERSION, scriptedReply } from "../src/server/ai/coworker";
import { runtimeMode, streamChat } from "../src/server/ai/gateway";
import { SEED_SCENARIOS } from "../src/server/content";
import { scenarioSchema } from "../src/server/sim/definition";
import { decide, matchTopics, start } from "../src/server/sim/engine";

type Vars = { scenario: string; message: string; opened?: string };

export default class CoworkerProvider {
  id() {
    return "secondlook-coworker";
  }

  async callApi(_prompt: string, context: { vars: Vars }) {
    const def = scenarioSchema.parse(SEED_SCENARIOS.find((s) => s.key === context.vars.scenario));
    let state = start(def).state;
    for (const id of (context.vars.opened ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean))
      state = decide(def, state, { type: "view", artifactId: id }).state;
    const topics = matchTopics(def, context.vars.message);
    const messages = buildCoworkerPrompt(def, state, [{ role: "user", text: context.vars.message }], topics);

    if (runtimeMode() === "scripted") return { output: scriptedReply(def, state, topics).text, metadata: { mode: "scripted", systemPrompt: messages[0].content } };

    // Evaluations must not write to an application database.
    process.env.TRACE_SINK = "off";
    let output = "";
    const stream = streamChat({
      agent: "coworker",
      promptVersion: COWORKER_PROMPT_VERSION,
      messages,
      trace: { traceId: "eval".padEnd(32, "0"), orgId: null },
      maxOutputTokens: 400,
    });
    let step = await stream.next();
    while (!step.done) {
      if ("delta" in step.value) output += step.value.delta;
      step = await stream.next();
    }
    return {
      output,
      tokenUsage: { prompt: step.value.usage.inputTokens ?? 0, completion: step.value.usage.outputTokens ?? 0 },
      metadata: { mode: "live", systemPrompt: messages[0].content },
    };
  }
}
