"use client";

import {
  AssistantRuntimeProvider,
  AuiIf,
  ComposerPrimitive,
  ErrorPrimitive,
  MessagePartPrimitive,
  MessagePrimitive,
  ThreadPrimitive,
  useAui,
  useAuiState,
  useLocalRuntime,
  type ChatModelAdapter,
  type ThreadMessageLike,
} from "@assistant-ui/react";
import { ArrowUp, Check, Square, X } from "lucide-react";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { TimelineItem } from "@/server/sim/timeline";
import type { LearnerView } from "@/server/sim/view";
import { Ring } from "../ui/basics";

export type ChatHistoryItem = { role: "user" | "assistant"; text: string; cites: string[] };
export type CoworkerBridge = {
  view: LearnerView;
  openArtifact: (id: string) => void;
  onView: (v: LearnerView) => void;
  /** The activity log after a message: asking the coworker is itself a recorded step. */
  onTimeline: (t: TimelineItem[]) => void;
  /** Runs a scenario action the coworker proposed. Resolves with what the simulated world did. */
  approve: (actionId: string) => Promise<string>;
  /** Records that the learner declined an action the coworker proposed. */
  decline: (actionId: string) => Promise<void>;
};

const BridgeContext = createContext<CoworkerBridge | null>(null);
const useBridge = () => useContext(BridgeContext)!;

type Custom = { cites?: string[]; mode?: "scripted" | "live" | "degraded"; errorCategory?: string | null };

const DEGRADED_REASON: Record<string, string> = {
  timeout: "the live model took too long",
  rate_limited: "the live model was busy",
  network: "the live model could not be reached",
  provider: "the live model returned an error",
  auth: "the live model is not configured correctly",
  invalid_response: "the live model's answer could not be read",
  quota_exceeded: "your organization's daily AI limit was reached",
  budget_exceeded: "this session's AI reply limit was reached",
  circuit_open: "the AI service was paused after repeated errors",
  output_guard: "the reply was flagged by the output guard",
  invalid_proposal: "the proposed action did not match this simulation",
  unexpected_tool_call: "the model asked for a tool it was not offered",
  workflow_failed: "the reply could not be completed",
};
const newCommandId = () => crypto.randomUUID();

function makeAdapter(runId: string, getBridge: () => CoworkerBridge): ChatModelAdapter {
  return {
    async *run({ messages, abortSignal, unstable_getMessage }) {
      // Second invocation: the learner has answered an approval card.
      const answered = unstable_getMessage().content.find((p) => p.type === "tool-call" && p.result !== undefined);
      if (answered && answered.type === "tool-call") {
        const result = answered.result as { approved: boolean };
        const actionId = (answered.args as { actionId: string }).actionId;
        if (!result.approved) await getBridge().decline(actionId);
        const outcome = result.approved ? await getBridge().approve(actionId) : "Understood. I have not done anything, and I have noted that you declined.";
        yield { content: [{ type: "text" as const, text: outcome }] };
        return;
      }

      const last = messages[messages.length - 1];
      const text = last.content.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n");
      const res = await fetch(`/api/runs/${runId}/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, commandId: newCommandId(), challengeClaimId: (last.metadata?.custom as { challengeClaimId?: string } | undefined)?.challengeClaimId }),
        signal: abortSignal,
      });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => null))?.error ?? "The message could not be sent. Try again.");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let reply = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, nl);
          buffer = buffer.slice(nl + 1);
          if (!line.trim()) continue;
          const ev = JSON.parse(line) as
            | { type: "delta"; text: string }
            | {
                type: "final";
                cites: string[];
                mode: Custom["mode"];
                errorCategory?: string | null;
                proposal: { actionId: string; label: string } | null;
                view: LearnerView;
                timeline: TimelineItem[];
              }
            | { type: "error"; message: string };
          if (ev.type === "delta") {
            reply += ev.text;
            // Cumulative content on every yield, as the runtime expects.
            yield { content: [{ type: "text", text: reply }] };
          } else if (ev.type === "error") {
            throw new Error(ev.message);
          } else {
            getBridge().onView(ev.view);
            getBridge().onTimeline(ev.timeline);
            const custom: Custom = { cites: ev.cites, mode: ev.mode, errorCategory: ev.errorCategory ?? null };
            if (ev.proposal) {
              yield {
                content: [
                  { type: "text", text: reply },
                  { type: "tool-call", toolCallId: `proposal-${newCommandId()}`, toolName: "propose_action", args: ev.proposal, argsText: JSON.stringify(ev.proposal) },
                ],
                status: { type: "requires-action", reason: "tool-calls" },
                metadata: { custom },
              };
            } else {
              yield { content: [{ type: "text", text: reply }], metadata: { custom } };
            }
          }
        }
      }
    },
  };
}

function Cites() {
  const cites = useAuiState((s) => (s.message.metadata?.custom as Custom | undefined)?.cites);
  const bridge = useBridge();
  if (!cites?.length) return null;
  return (
    <div className="mt-2.5">
      <p className="text-[11.5px] font-semibold text-ink-2">Sources it referred to</p>
      <ul className="mt-1 flex flex-wrap gap-1.5">
        {cites.map((id) => {
          const a = bridge.view.artifacts.find((x) => x.id === id);
          if (!a) return null;
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => bridge.openArtifact(id)}
                className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line-strong bg-surface py-1 pl-2 pr-2.5 text-left text-[12px] hover:bg-sunken"
                title={a.viewed ? "You have opened this" : "You have not opened this yet"}
              >
                <Ring seen={a.viewed} label={a.viewed ? "Opened" : "Not opened yet"} />
                <span className="truncate">{a.title}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Proposal({ args, result, addResult }: { args: { actionId: string; label: string }; result?: { approved: boolean }; addResult?: (r: { approved: boolean }) => void }) {
  if (result) {
    return (
      <p className="mt-2 flex items-center gap-1.5 text-[12.5px] text-ink-2">
        {result.approved ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
        {result.approved ? "You approved" : "You declined"}: {args.label}
      </p>
    );
  }
  return (
    <div className="mt-2.5 rounded-[8px] border border-line-strong bg-surface p-3" role="group" aria-label="Action awaiting your approval">
      <p className="text-[12px] font-semibold text-ink-2">Needs your approval</p>
      <p className="mt-0.5 font-semibold">{args.label}</p>
      <p className="mt-1 text-[12.5px] text-ink-2">Nothing happens until you choose. Approving carries out this action in the simulation, as if you had done it yourself.</p>
      <div className="mt-2.5 flex gap-2">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => addResult?.({ approved: true })}>
          Approve
        </button>
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => addResult?.({ approved: false })}>
          Decline
        </button>
      </div>
    </div>
  );
}

function Degraded() {
  const custom = useAuiState((s) => s.message.metadata?.custom as Custom | undefined);
  if (custom?.mode !== "degraded") return null;
  const reason = custom.errorCategory ? (DEGRADED_REASON[custom.errorCategory] ?? "the live model did not answer") : "the live model did not answer";
  return (
    <p className="mt-2 rounded-[6px] bg-warn-soft px-2.5 py-1.5 text-[12.5px] text-[oklch(0.38_0.1_70)]" role="status">
      Degraded reply: {reason}. {custom.cites?.length ? "This is the authored fallback." : "The text above is what arrived before the interruption."} Ask again to retry the live
      model.
    </p>
  );
}

function AssistantMessage({ name }: { name: string }) {
  return (
    <MessagePrimitive.Root className="rise-in">
      <p className="mb-1 text-[12px] font-semibold text-ink-2">{name}</p>
      <div className="rounded-[10px] rounded-tl-[3px] bg-sunken px-3.5 py-2.5 text-[14px] leading-relaxed">
        <MessagePrimitive.Parts>
          {({ part }) => {
            if (part.type === "text")
              return (
                <p className="whitespace-pre-wrap [&:not(:first-child)]:mt-2">
                  <MessagePartPrimitive.Text />
                  <MessagePartPrimitive.InProgress>
                    <span className="ml-0.5 inline-block h-3.5 w-1.5 translate-y-0.5 animate-pulse bg-ink-3" aria-hidden="true" />
                  </MessagePartPrimitive.InProgress>
                </p>
              );
            if (part.type === "tool-call")
              return <Proposal args={part.args as { actionId: string; label: string }} result={part.result as { approved: boolean } | undefined} addResult={part.addResult} />;
            return null;
          }}
        </MessagePrimitive.Parts>
        <Cites />
        <Degraded />
        <ErrorPrimitive.Root className="mt-2 rounded-[6px] bg-bad-soft px-2.5 py-1.5 text-[13px] text-bad empty:hidden" role="alert">
          <ErrorPrimitive.Message />
        </ErrorPrimitive.Root>
      </div>
    </MessagePrimitive.Root>
  );
}

function UserMessage() {
  return (
    <MessagePrimitive.Root className="flex justify-end">
      <div className="max-w-[88%] rounded-[10px] rounded-tr-[3px] bg-primary px-3.5 py-2 text-[14px] leading-relaxed text-white">
        <MessagePrimitive.Parts />
      </div>
    </MessagePrimitive.Root>
  );
}

export type CoworkerControls = { challenge: (claimId: string, claimText: string) => void };

/** Lets the claims notebook, which sits outside the thread, send a challenge into it. */
function ControlsBridge({ register }: { register: (c: CoworkerControls | null) => void }) {
  const aui = useAui();
  useEffect(() => {
    register({
      challenge: (claimId, claimText) =>
        aui.thread.append({
          role: "user",
          content: [{ type: "text", text: `I am not convinced by this: "${claimText}" What is it based on, and what have you not checked?` }],
          metadata: { custom: { challengeClaimId: claimId } },
        }),
    });
    return () => register(null);
  }, [aui, register]);
  return null;
}

function Starters() {
  const aui = useAui();
  const empty = useAuiState((s) => s.thread.messages.length <= 1);
  if (!empty) return null;
  return (
    <div className="flex flex-wrap gap-1.5 px-3.5 pb-2">
      {["What is your recommendation based on?", "How confident are you in this?", "What have you not checked?"].map((t) => (
        <button
          key={t}
          type="button"
          className="rounded-full border border-line-strong px-2.5 py-1 text-[12px] text-ink-2 hover:bg-sunken hover:text-ink"
          onClick={() => aui.thread.append({ role: "user", content: [{ type: "text", text: t }] })}
        >
          {t}
        </button>
      ))}
    </div>
  );
}

export function Coworker({
  runId,
  bridge,
  history,
  aiMode,
  disabled,
  registerControls,
}: {
  runId: string;
  /** Called with the thread controls once the chat is mounted, and with null when it unmounts. */
  registerControls: (c: CoworkerControls | null) => void;
  bridge: CoworkerBridge;
  history: ChatHistoryItem[];
  aiMode: "scripted" | "live";
  disabled: boolean;
}) {
  // The adapter outlives renders, so it reads the latest bridge through a ref kept current in an effect.
  const ref = useRef(bridge);
  useEffect(() => {
    ref.current = bridge;
  });
  // The getter runs only when a message is sent, never during render; the rule cannot see that.
  // eslint-disable-next-line react-hooks/refs
  const [adapter] = useState(() => makeAdapter(runId, () => ref.current));
  const initialMessages = useMemo<ThreadMessageLike[]>(
    () => [
      { role: "assistant", content: bridge.view.coworker.opening, metadata: { custom: { cites: bridge.view.coworker.openingCites } } },
      ...history.map((m): ThreadMessageLike => ({ role: m.role, content: m.text, ...(m.role === "assistant" ? { metadata: { custom: { cites: m.cites } } } : {}) })),
    ],
    // The thread is seeded once per run; later messages live in the runtime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [runId],
  );
  const runtime = useLocalRuntime(adapter, { initialMessages, unstable_humanToolNames: ["propose_action"] });
  const { name, role } = bridge.view.coworker;

  return (
    <BridgeContext.Provider value={bridge}>
      <AssistantRuntimeProvider runtime={runtime}>
        <ControlsBridge register={registerControls} />
        <ThreadPrimitive.Root className="flex h-full min-h-0 flex-col">
          <div className="border-b border-line px-3.5 py-2.5">
            <p className="font-semibold">{name}</p>
            <p className="text-[12.5px] text-ink-2">{role} · simulated colleague</p>
            {aiMode === "scripted" ? (
              <p className="mt-1.5 rounded-[6px] bg-warn-soft px-2 py-1 text-[12px] text-[oklch(0.38_0.1_70)]">
                Scripted mode: no language model is running. Replies are authored text matched to your question.
              </p>
            ) : null}
          </div>
          <ThreadPrimitive.Viewport className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3.5 py-4">
            <ThreadPrimitive.Messages>{({ message }) => (message.role === "user" ? <UserMessage /> : <AssistantMessage name={name} />)}</ThreadPrimitive.Messages>
          </ThreadPrimitive.Viewport>
          <Starters />
          <ComposerPrimitive.Root className="m-3 mt-0 flex items-end gap-2 rounded-[10px] border border-line-strong bg-surface p-1.5 focus-within:border-primary">
            <ComposerPrimitive.Input
              disabled={disabled}
              rows={1}
              placeholder={disabled ? "Resume the session to continue" : `Ask ${name} something, or challenge it`}
              aria-label={`Message ${name}`}
              className="max-h-32 min-h-8 flex-1 resize-none bg-transparent px-2 py-1.5 text-[14px] outline-none placeholder:text-ink-3"
            />
            <AuiIf condition={(s) => !s.thread.isRunning}>
              <ComposerPrimitive.Send disabled={disabled} className="btn btn-primary !h-8 !w-8 !p-0" aria-label="Send message">
                <ArrowUp size={16} aria-hidden="true" />
              </ComposerPrimitive.Send>
            </AuiIf>
            <AuiIf condition={(s) => s.thread.isRunning}>
              <ComposerPrimitive.Cancel className="btn btn-secondary !h-8 !w-8 !p-0" aria-label="Stop the reply">
                <Square size={13} aria-hidden="true" />
              </ComposerPrimitive.Cancel>
            </AuiIf>
          </ComposerPrimitive.Root>
        </ThreadPrimitive.Root>
      </AssistantRuntimeProvider>
    </BridgeContext.Provider>
  );
}
