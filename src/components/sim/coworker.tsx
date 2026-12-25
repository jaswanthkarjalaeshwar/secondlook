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
import * as Menu from "@radix-ui/react-dropdown-menu";
import { ArrowUp, Bookmark, BookmarkCheck, BookmarkPlus, Check, Pin, Square, X } from "lucide-react";
import Link from "next/link";
import { createContext, useContext, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { keepPrompt, usedPrompt } from "@/app/actions";
import type { SavedPrompt } from "@/server/prompts/service";
import { STARTER_PROMPTS } from "@/server/prompts/starters";
import type { TimelineItem } from "@/server/sim/timeline";
import type { LearnerView } from "@/server/sim/view";
import { Orb, Ring } from "../ui/basics";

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

/** The learner's saved prompts, shared by the picker in the composer and the save control under each question. */
type PromptShelf = { prompts: SavedPrompt[]; save: (body: string) => Promise<string | null>; saving: boolean };
const ShelfContext = createContext<PromptShelf | null>(null);
const useShelf = () => useContext(ShelfContext)!;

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
    <div className="mt-3">
      <p className="text-[12.5px] text-ink-3">Sources it referred to</p>
      <ul className="mt-1.5 flex flex-wrap gap-1.5">
        {cites.map((id) => {
          const a = bridge.view.artifacts.find((x) => x.id === id);
          if (!a) return null;
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => bridge.openArtifact(id)}
                className="chip !bg-surface !pl-2.5 shadow-card"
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
      <p className="mt-2 flex items-center gap-1.5 text-[13.5px] text-ink-2">
        {result.approved ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
        {result.approved ? "You approved" : "You declined"}: {args.label}
      </p>
    );
  }
  return (
    <div className="mt-3 rounded-[14px] bg-surface p-4 shadow-card" role="group" aria-label="Action awaiting your approval">
      <p className="text-[13px] font-medium text-warn">Needs your approval</p>
      <p className="mt-0.5 font-semibold">{args.label}</p>
      <p className="mt-1 text-[13px] text-ink-2">Nothing happens until you choose. Approving carries out this action in the simulation, as if you had done it yourself.</p>
      <div className="mt-3 flex gap-2">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => addResult?.({ approved: true })}>
          Approve
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => addResult?.({ approved: false })}>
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
    <p className="mt-2.5 rounded-[10px] bg-warn-soft px-3 py-2 text-[13px] text-warn" role="status">
      Degraded reply: {reason}. {custom.cites?.length ? "This is the authored fallback." : "The text above is what arrived before the interruption."} Ask again to retry the live
      model.
    </p>
  );
}

function AssistantMessage({ name }: { name: string }) {
  return (
    <MessagePrimitive.Root className="rise-in">
      <p className="sr-only">{name}</p>
      <div className="mr-6 w-fit max-w-full rounded-[20px] rounded-bl-[6px] bg-sunken px-4 py-3 text-[15px] leading-[1.5]">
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
        <ErrorPrimitive.Root className="mt-2 rounded-[10px] bg-bad-soft px-3 py-2 text-[13.5px] text-bad empty:hidden" role="alert">
          <ErrorPrimitive.Message />
        </ErrorPrimitive.Root>
      </div>
    </MessagePrimitive.Root>
  );
}

function UserMessage() {
  const shelf = useShelf();
  const text = useAuiState((s) => s.message.content.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n")).trim();
  const saved = shelf.prompts.some((p) => p.body === text);
  return (
    <MessagePrimitive.Root className="rise-in group flex flex-col items-end">
      <div className="ml-10 whitespace-pre-wrap rounded-[20px] rounded-br-[6px] bg-fill px-4 py-2.5 text-[15px] leading-[1.5] text-white">
        <MessagePrimitive.Parts />
      </div>
      <button
        type="button"
        className="mr-1 mt-1 inline-flex items-center gap-1 text-[12.5px] text-ink-3 hover:text-ink disabled:hover:text-ink-3"
        disabled={saved || shelf.saving || !text}
        onClick={() => void shelf.save(text)}
      >
        {saved ? <BookmarkCheck size={13} aria-hidden="true" /> : <Bookmark size={13} aria-hidden="true" />}
        {saved ? "Saved" : "Save prompt"}
      </button>
    </MessagePrimitive.Root>
  );
}

/** Opens the learner's saved prompts. Choosing one writes it into the message, where it can be edited before sending. */
function PromptPicker({ disabled }: { disabled: boolean }) {
  const aui = useAui();
  const shelf = useShelf();
  const typed = useAuiState((s) => s.composer.text).trim();
  const [note, setNote] = useState<string | null>(null);
  const known = shelf.prompts.some((p) => p.body === typed);
  const put = (text: string) => {
    aui.composer.setText(text);
    // The menu returns focus to its button first; the message box should have it instead.
    setTimeout(() => document.querySelector<HTMLTextAreaElement>("[data-composer]")?.focus(), 30);
  };
  return (
    <Menu.Root onOpenChange={() => setNote(null)}>
      <Menu.Trigger className="btn btn-quiet btn-icon btn-sm" aria-label="Saved prompts" title="Saved prompts" disabled={disabled}>
        <Bookmark size={17} aria-hidden="true" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content align="start" side="top" sideOffset={12} collisionPadding={12} className="menu-panel flex max-h-[min(440px,60vh)] w-[min(340px,calc(100vw-24px))] flex-col">
          <div className="min-h-0 overflow-y-auto">
            {shelf.prompts.length ? (
              <Menu.Group>
                <Menu.Label className="px-2.5 pb-1 pt-1.5 text-[12.5px] font-medium text-ink-3">Your prompts</Menu.Label>
                {shelf.prompts.map((p) => (
                  <Menu.Item
                    key={p.id}
                    className="menu-item !items-start"
                    onSelect={() => {
                      put(p.body);
                      void usedPrompt(p.id);
                    }}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{p.title}</span>
                      {p.body !== p.title ? <span className="line-clamp-2 text-[13px] text-ink-3">{p.body}</span> : null}
                    </span>
                    {p.pinned ? <Pin size={13} className="mt-1 flex-none text-primary" fill="currentColor" aria-label="Pinned" /> : null}
                  </Menu.Item>
                ))}
              </Menu.Group>
            ) : null}
            {shelf.prompts.length < 4 ? (
              <Menu.Group>
                <Menu.Label className="px-2.5 pb-1 pt-1.5 text-[12.5px] font-medium text-ink-3">Suggestions</Menu.Label>
                {STARTER_PROMPTS.filter((s) => !shelf.prompts.some((p) => p.body === s.body)).map((s) => (
                  <Menu.Item key={s.title} className="menu-item !items-start" onSelect={() => put(s.body)}>
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{s.title}</span>
                      <span className="line-clamp-2 text-[13px] text-ink-3">{s.body}</span>
                    </span>
                  </Menu.Item>
                ))}
              </Menu.Group>
            ) : null}
          </div>
          <Menu.Separator className="mx-2 my-1.5 h-px flex-none bg-line" />
          <Menu.Item
            className="menu-item flex-none data-[disabled]:opacity-45"
            disabled={!typed || known || shelf.saving}
            onSelect={(e) => {
              e.preventDefault();
              void shelf.save(typed).then((error) => setNote(error ?? "Saved to your prompts."));
            }}
          >
            <BookmarkPlus size={16} className="text-primary" aria-hidden="true" />
            {known ? "This message is saved" : typed ? "Save this message as a prompt" : "Type a message to save it"}
          </Menu.Item>
          <Menu.Item className="menu-item flex-none" asChild>
            <Link href="/prompts" target="_blank">
              Manage saved prompts
            </Link>
          </Menu.Item>
          {note ? (
            <p role="status" className="px-2.5 pb-1.5 text-[13px] text-ink-2">
              {note}
            </p>
          ) : null}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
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
    <div className="flex flex-wrap gap-1.5 px-4 pb-2.5">
      {["What is your recommendation based on?", "How confident are you in this?", "What have you not checked?"].map((t) => (
        <button key={t} type="button" className="chip" onClick={() => aui.thread.append({ role: "user", content: [{ type: "text", text: t }] })}>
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
  prompts,
  aiMode,
  disabled,
  registerControls,
}: {
  runId: string;
  /** Called with the thread controls once the chat is mounted, and with null when it unmounts. */
  registerControls: (c: CoworkerControls | null) => void;
  bridge: CoworkerBridge;
  history: ChatHistoryItem[];
  prompts: SavedPrompt[];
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
  const [shelf, setShelf] = useState(prompts);
  const [saving, startSaving] = useTransition();
  const save = (body: string) =>
    new Promise<string | null>((resolve) =>
      startSaving(async () => {
        const out = await keepPrompt({ title: "", body });
        if (out.ok && out.data) setShelf(out.data.prompts);
        resolve(out.ok ? null : out.error);
      }),
    );

  return (
    <BridgeContext.Provider value={bridge}>
      <ShelfContext.Provider value={{ prompts: shelf, save, saving }}>
        <AssistantRuntimeProvider runtime={runtime}>
          <ControlsBridge register={registerControls} />
          <ThreadPrimitive.Root className="flex h-full min-h-0 flex-col">
            <div className="border-b border-line px-4 pb-3 pt-0.5">
              <div className="flex items-center gap-3">
                <Orb size={34} />
                <div className="min-w-0">
                  <p className="font-semibold leading-tight">{name}</p>
                  <p className="truncate text-[13px] text-ink-3">{role} · simulated colleague</p>
                </div>
              </div>
              {aiMode === "scripted" ? (
                <p className="mt-2.5 rounded-[10px] bg-warn-soft px-3 py-2 text-[12.5px] leading-snug text-warn">
                  Scripted mode: no language model is running. Replies are authored text matched to your question.
                </p>
              ) : null}
            </div>
            <ThreadPrimitive.Viewport className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
              <ThreadPrimitive.Messages>{({ message }) => (message.role === "user" ? <UserMessage /> : <AssistantMessage name={name} />)}</ThreadPrimitive.Messages>
            </ThreadPrimitive.Viewport>
            <Starters />
            <ComposerPrimitive.Root className="m-3 mt-0 flex flex-none items-end gap-1 rounded-[23px] border border-line-strong bg-surface p-[7px] transition-shadow focus-within:border-primary focus-within:shadow-[0_0_0_3.5px_color-mix(in_srgb,var(--primary)_26%,transparent)]">
              <PromptPicker disabled={disabled} />
              <ComposerPrimitive.Input
                data-composer=""
                disabled={disabled}
                rows={1}
                placeholder={disabled ? "Resume to continue" : `Ask or challenge ${name}`}
                aria-label={`Message ${name}`}
                className="max-h-32 min-h-[30px] min-w-0 flex-1 resize-none bg-transparent px-1 py-1 text-[15px] leading-[22px] outline-none placeholder:text-ink-3"
              />
              <AuiIf condition={(s) => !s.thread.isRunning}>
                <ComposerPrimitive.Send disabled={disabled} className="btn btn-primary btn-icon btn-sm" aria-label="Send message">
                  <ArrowUp size={16} aria-hidden="true" />
                </ComposerPrimitive.Send>
              </AuiIf>
              <AuiIf condition={(s) => s.thread.isRunning}>
                <ComposerPrimitive.Cancel className="btn btn-secondary btn-icon btn-sm" aria-label="Stop the reply">
                  <Square size={13} aria-hidden="true" />
                </ComposerPrimitive.Cancel>
              </AuiIf>
            </ComposerPrimitive.Root>
          </ThreadPrimitive.Root>
        </AssistantRuntimeProvider>
      </ShelfContext.Provider>
    </BridgeContext.Provider>
  );
}
