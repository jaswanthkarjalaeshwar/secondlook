import { NextResponse } from "next/server";
import { z } from "zod";
import { coworkerReply } from "@/server/ai/coworker";
import { AuthError } from "@/server/auth/permissions";
import { allow } from "@/server/auth/ratelimit";
import { requireActorApi } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { appendSessionTurn, loadSessionMemory } from "@/server/memory/session";
import { matchTopics, type RunState } from "@/server/sim/engine";
import { CommandError, dispatch, getOwnRun, loadDefinition, listEvents } from "@/server/sim/service";
import { buildTimeline } from "@/server/sim/timeline";
import { toLearnerView } from "@/server/sim/view";

const body = z.object({
  commandId: z.string().min(8).max(64),
  text: z.string().trim().min(1).max(2000),
  /** Set when the message is a challenge to one specific claim (the ChallengeAIClaim action). */
  challengeClaimId: z.string().max(80).optional(),
});

/**
 * Coworker chat. Streams newline-delimited JSON:
 *   {type:"meta", mode, provider}  {type:"delta", text}  {type:"final", cites, proposal, view}
 * The learner's message is recorded as a simulation event before any model is called, so the
 * assessment never depends on what the model said.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireActorApi();
    const { id } = await ctx.params;
    if (!(await allow(`chat:${actor.userId}`, 30, 60))) return NextResponse.json({ error: "Too many messages. Wait a moment and try again." }, { status: 429 });
    const parsed = body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Write a message of up to 2,000 characters." }, { status: 400 });

    const db = await getDb();
    const run = await getOwnRun(actor, id);
    const { text, commandId } = parsed.data;

    const def = await loadDefinition(db, run.scenarioVersionId, actor.orgId);
    // A challenge names its claim, so the reply is routed by the claim's own words as well as the learner's.
    const claim = parsed.data.challengeClaimId ? def.coworker.claims.find((c) => c.id === parsed.data.challengeClaimId) : undefined;
    if (parsed.data.challengeClaimId && !claim) return NextResponse.json({ error: "That claim is not part of this simulation." }, { status: 400 });
    if (claim) await dispatch(actor, id, { type: "challenge", claimId: claim.id }, `${commandId}:challenge`);
    const topicIds = matchTopics(def, claim ? `${claim.text} ${text}` : text);
    // The state before the question decides whether the coworker concedes a point.
    const stateBefore = run.state as RunState;
    // Every message is one recorded event, including ones that match no authored topic.
    const asked = await dispatch(actor, id, { type: "ask", topics: topicIds }, commandId);
    if (asked.duplicate) return NextResponse.json({ error: "That message was already sent." }, { status: 409 });
    const stateAfter = asked.run.state as RunState;

    // Session memory is this run only, bounded, and tenant-scoped. It carries no earlier
    // assessment and no hidden material.
    const memory = await loadSessionMemory({ orgId: actor.orgId, runId: id, traceId: run.traceId });
    await appendSessionTurn({ orgId: actor.orgId, runId: id, role: "user", text, meta: {}, traceId: run.traceId });
    const history = [{ role: "assistant" as const, text: def.coworker.opening }, ...memory.turns.map((m) => ({ role: m.role, text: m.text })), { role: "user" as const, text }];

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (o: unknown) => controller.enqueue(encoder.encode(JSON.stringify(o) + "\n"));
        let full = "";
        try {
          const gen = coworkerReply({
            def,
            state: stateBefore,
            history,
            userText: text,
            topicIds,
            trace: { traceId: run.traceId, orgId: actor.orgId, runId: id, scenarioId: run.scenarioId },
            signal: req.signal,
          });
          let step = await gen.next();
          while (!step.done) {
            full += step.value.delta;
            send({ type: "delta", text: step.value.delta });
            step = await gen.next();
          }
          const reply = step.value;
          await appendSessionTurn({
            orgId: actor.orgId,
            runId: id,
            role: "assistant",
            text: full,
            meta: { mode: reply.mode, provider: reply.provider, cites: reply.cites, proposal: reply.proposal, errorCategory: reply.errorCategory ?? null },
            traceId: run.traceId,
          });
          send({
            type: "final",
            mode: reply.mode,
            provider: reply.provider,
            cites: reply.cites,
            proposal: reply.proposal,
            errorCategory: reply.errorCategory ?? null,
            view: toLearnerView(def, stateAfter),
            timeline: buildTimeline(def, await listEvents(db, id, actor.orgId), false),
          });
        } catch {
          if (full)
            await appendSessionTurn({ orgId: actor.orgId, runId: id, role: "assistant", text: full, meta: { mode: "interrupted" }, traceId: run.traceId }).catch(() => {});
          if (!req.signal.aborted) send({ type: "error", message: "The reply was interrupted. Your question was recorded; ask again to continue." });
        } finally {
          controller.close();
        }
      },
    });
    return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof AuthError) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof CommandError) return NextResponse.json({ error: e.message }, { status: 409 });
    console.error(JSON.stringify({ level: "error", msg: "chat_failed", error: String(e) }));
    return NextResponse.json({ error: "Something went wrong on our side. Try again." }, { status: 500 });
  }
}
