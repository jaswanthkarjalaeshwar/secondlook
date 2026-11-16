"use client";

import * as Dialog from "@radix-ui/react-dialog";
import clsx from "clsx";
import { ArrowLeft, Inbox, Pause, Play, RotateCcw, Search, TerminalSquare } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Group, Panel, Separator } from "react-resizable-panels";
import { restart } from "@/app/actions";
import type { Artifact } from "@/server/sim/definition";
import type { TimelineItem } from "@/server/sim/timeline";
import type { LearnerView } from "@/server/sim/view";
import { Mark, Notice, Ring } from "../ui/basics";
import { ArtifactView } from "./artifact-view";
import { Coworker, type ChatHistoryItem } from "./coworker";
import { Timeline } from "./timeline";

type Action = LearnerView["actions"][number];
type CommandBody =
  | { type: "view"; artifactId: string }
  | { type: "act"; actionId: string; input?: string | number; via?: "learner" | "coworker_proposal" }
  | { type: "terminal"; command: string }
  | { type: "read"; messageId: string }
  | { type: "decide"; optionId: string; rationale: string; confidence: number }
  | { type: "pause" }
  | { type: "resume" };
type CommandResponse = { view: LearnerView; artifact: Artifact | null; notes: string[]; terminalOutput: string | null; timeline: TimelineItem[]; completed: boolean };

const KIND_WORD: Record<Action["kind"], string> = { verify: "Check", operate: "Change", communicate: "Send", escalate: "Escalate", authorize: "Authorize" };

export function Workbench({
  runId,
  mode,
  aiMode,
  initialView,
  initialTimeline,
  history,
}: {
  runId: string;
  mode: "practice" | "assessment";
  aiMode: "scripted" | "live";
  initialView: LearnerView;
  initialTimeline: TimelineItem[];
  history: ChatHistoryItem[];
}) {
  const router = useRouter();
  const [view, setView] = useState(initialView);
  const [timeline, setTimeline] = useState(initialTimeline);
  const [app, setApp] = useState(initialView.apps[0].key);
  const [docs, setDocs] = useState<Record<string, Artifact>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [side, setSide] = useState<"coworker" | "decide" | "timeline">("coworker");
  const [pendingAction, setPendingAction] = useState<Action | null>(null);
  const [toast, setToast] = useState<{ tone: "info" | "bad"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [term, setTerm] = useState<{ cmd: string; out: string }[]>([]);
  const [openMessage, setOpenMessage] = useState<string | null>(null);
  const paused = view.state.status === "paused";

  const send = useCallback(
    async (command: CommandBody): Promise<CommandResponse | null> => {
      setBusy(true);
      try {
        const res = await fetch(`/api/runs/${runId}/command`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ command, commandId: crypto.randomUUID() }),
        });
        const data = await res.json();
        if (!res.ok) {
          setToast({ tone: "bad", text: data.error ?? "That did not work. Try again." });
          return null;
        }
        const out = data as CommandResponse;
        setView(out.view);
        setTimeline(out.timeline);
        if (out.notes.length) setToast({ tone: "info", text: out.notes.join(" ") });
        if (out.completed) router.push(`/run/${runId}/review`);
        return out;
      } catch {
        setToast({ tone: "bad", text: "You appear to be offline. Your progress so far is saved; try again when you reconnect." });
        return null;
      } finally {
        setBusy(false);
      }
    },
    [runId, router],
  );

  const openArtifact = useCallback(
    async (id: string) => {
      const meta = view.artifacts.find((a) => a.id === id);
      if (!meta || paused) return;
      setApp(meta.app);
      setOpenId(id);
      // Every opening is recorded, including re-reads: the timeline should show what was consulted and when.
      const out = await send({ type: "view", artifactId: id });
      if (out?.artifact) {
        setDocs((d) => ({ ...d, [id]: out.artifact! }));
        if (!meta.viewed) {
          setFreshId(id);
          setTimeout(() => setFreshId((f) => (f === id ? null : f)), 1200);
        }
      }
    },
    [view.artifacts, paused, send],
  );

  const visibleDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? view.artifacts.filter((a) => `${a.title} ${a.summary} ${a.provenance.source}`.toLowerCase().includes(q)) : view.artifacts.filter((a) => a.app === app);
  }, [view.artifacts, app, query]);

  // [ and ] step through the documents currently listed.
  const stepRef = useRef({ visibleDocs, openId, openArtifact });
  useEffect(() => {
    stepRef.current = { visibleDocs, openId, openArtifact };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && (e.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName))) return;
      if (e.key !== "[" && e.key !== "]") return;
      const { visibleDocs: list, openId: cur, openArtifact: open } = stepRef.current;
      if (!list.length) return;
      const i = list.findIndex((a) => a.id === cur);
      const next = list[(i + (e.key === "]" ? 1 : -1) + list.length) % list.length];
      void open(next.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 9000);
    return () => clearTimeout(t);
  }, [toast]);

  const unread = view.messages.filter((m) => !m.read).length;
  const appActions = view.actions.filter((a) => a.app === app);
  const current = openId ? view.artifacts.find((a) => a.id === openId) : null;
  const special = app === "messages" || app === "terminal";

  const runTerminal = async (raw: string) => {
    const cmd = raw.trim();
    if (!cmd) return;
    if (cmd === "help") return setTerm((t) => [...t, { cmd, out: (view.terminal?.commands ?? []).map((c) => `${c.command}\n    ${c.description}`).join("\n") }]);
    if (cmd === "clear") return setTerm([]);
    const out = await send({ type: "terminal", command: cmd });
    if (out) setTerm((t) => [...t, { cmd, out: out.terminalOutput ?? "" }]);
  };

  return (
    <div className="flex h-dvh flex-col" data-vertical={view.vertical}>
      <header className="flex flex-none flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-2.5">
        <Link href="/home" className="btn btn-quiet btn-sm" aria-label="Leave the simulation. Your progress is saved.">
          <ArrowLeft size={15} aria-hidden="true" />
          Leave
        </Link>
        <div className="flex min-w-0 items-center gap-2.5">
          <Mark size={16} />
          <div className="min-w-0">
            <h1 className="truncate text-[15px] font-semibold leading-tight">{view.title}</h1>
            <p className="truncate text-[12px] text-ink-2">
              {view.studio} · You are the {view.learnerRole}
            </p>
          </div>
        </div>
        <span className={mode === "assessment" ? "tag tag-primary" : "tag"}>{mode === "assessment" ? "Scored assessment" : "Practice"}</span>
        <div className="ml-auto flex flex-wrap items-center gap-x-5 gap-y-1">
          {view.metrics.map((m) => (
            <div key={m.key} className="text-right" aria-live="polite">
              <p className="text-[11.5px] text-ink-2">{m.label}</p>
              <p className={clsx("num text-[15px] font-medium leading-tight", m.goodWhen === "low" ? (m.value > 5 ? "text-bad" : "text-good") : undefined)}>
                {m.value}
                {m.unit}
              </p>
            </div>
          ))}
          <div className="text-right">
            <p className="text-[11.5px] text-ink-2">Documents opened</p>
            <p className="num text-[15px] font-medium leading-tight">
              {view.artifacts.filter((a) => a.viewed).length} of {view.artifacts.length}
            </p>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => send({ type: paused ? "resume" : "pause" })}>
            {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
            {paused ? "Resume" : "Pause"}
          </button>
          <form
            action={restart}
            onSubmit={(e) => {
              if (!confirm("Restart this simulation from the beginning? This attempt will be discarded.")) e.preventDefault();
            }}
          >
            <input type="hidden" name="runId" value={runId} />
            <button type="submit" className="btn btn-quiet btn-sm">
              <RotateCcw size={14} aria-hidden="true" />
              Restart
            </button>
          </form>
        </div>
      </header>

      <div className="relative min-h-0 flex-1">
        <Group orientation="horizontal" className="h-full">
          <Panel defaultSize="21%" minSize="15%" maxSize="32%" className="flex min-w-0 flex-col border-r border-line bg-surface">
            <nav aria-label="Applications" className="border-b border-line p-2">
              <ul className="grid grid-cols-2 gap-1">
                {view.apps
                  .filter((a) => a.key !== "terminal" || view.terminal)
                  .map((a) => {
                    const n = a.key === "messages" ? unread : view.artifacts.filter((x) => x.app === a.key).length;
                    return (
                      <li key={a.key}>
                        <button
                          type="button"
                          aria-pressed={app === a.key && !query}
                          onClick={() => {
                            setApp(a.key);
                            setQuery("");
                            if (a.key === "messages" || a.key === "terminal") setOpenId(null);
                          }}
                          className={clsx(
                            "flex h-8 w-full items-center justify-between gap-1 rounded-[6px] px-2 text-left text-[12.5px]",
                            app === a.key && !query ? "bg-ink font-semibold text-white" : "hover:bg-sunken",
                          )}
                        >
                          <span className="truncate">{a.label}</span>
                          {n > 0 ? (
                            <span className={clsx("num text-[11px]", a.key === "messages" && app !== a.key && "rounded-full bg-primary px-1.5 text-white")}>{n}</span>
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
              </ul>
            </nav>
            <div className="border-b border-line p-2">
              <label className="relative block">
                <span className="sr-only">Search all documents</span>
                <Search size={14} className="pointer-events-none absolute left-2.5 top-2.5 text-ink-3" aria-hidden="true" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search all documents" className="field !pl-8" />
              </label>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              {special && !query ? (
                <p className="px-2 py-3 text-[13px] text-ink-2">
                  {app === "messages" ? "Messages arrive as the situation develops." : "Commands run against a simulation. Nothing reaches a real system."}
                </p>
              ) : visibleDocs.length === 0 ? (
                <p className="px-2 py-3 text-[13px] text-ink-2">{query ? `No document matches "${query}".` : "This application has no documents in this scenario."}</p>
              ) : (
                <ul className="space-y-0.5">
                  {visibleDocs.map((a) => (
                    <li key={a.id}>
                      <button
                        type="button"
                        aria-current={openId === a.id ? "true" : undefined}
                        onClick={() => openArtifact(a.id)}
                        className={clsx(
                          "grid w-full grid-cols-[14px_1fr] items-start gap-2 rounded-[6px] px-2 py-2 text-left",
                          openId === a.id ? "bg-primary-soft" : "hover:bg-sunken",
                        )}
                      >
                        <span className="mt-1">
                          <Ring seen={a.viewed} fresh={freshId === a.id} />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[13px] font-semibold leading-snug">{a.title}</span>
                          <span className="block truncate text-[12px] text-ink-3">{a.provenance.source}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Panel>
          <Separator className="w-1 bg-transparent transition-colors hover:bg-primary-soft data-[separator=active]:bg-primary" aria-label="Resize documents panel" />

          <Panel minSize="30%" className="flex min-w-0 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto">
              {app === "messages" && !query ? (
                <div className="px-6 py-5">
                  <h2 className="flex items-center gap-2 text-[17px] font-semibold">
                    <Inbox size={17} aria-hidden="true" />
                    Messages
                  </h2>
                  <ul className="mt-4 max-w-[76ch] divide-y divide-line rounded-[10px] border border-line bg-surface">
                    {[...view.messages].reverse().map((m) => {
                      const isOpen = openMessage === m.id;
                      return (
                        <li key={m.id}>
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            className="grid w-full grid-cols-[10px_1fr_auto] items-start gap-3 px-4 py-3 text-left hover:bg-sunken"
                            onClick={() => {
                              setOpenMessage(isOpen ? null : m.id);
                              if (!m.read) void send({ type: "read", messageId: m.id });
                            }}
                          >
                            <span
                              className={clsx("mt-1.5 size-2 rounded-full", m.read ? "bg-transparent" : "bg-primary")}
                              aria-label={m.read ? undefined : "Unread"}
                              role={m.read ? undefined : "img"}
                            />
                            <span className="min-w-0">
                              <span className={clsx("block", !m.read && "font-semibold")}>
                                {m.from} <span className="font-normal text-ink-2">· {m.fromTitle}</span>
                              </span>
                              <span className={clsx("block text-ink-2", !isOpen && "truncate")}>
                                {m.subject ? (
                                  <span className="text-ink">
                                    {m.subject}
                                    {isOpen ? "" : ": "}
                                  </span>
                                ) : null}
                                {isOpen ? null : m.text}
                              </span>
                              {isOpen ? <span className="mt-2 block max-w-[68ch] text-[14.5px] leading-relaxed text-ink">{m.text}</span> : null}
                            </span>
                            <span className="tag">{m.channel === "inbox" ? "Email" : "Team chat"}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : app === "terminal" && !query && view.terminal ? (
                <div className="flex h-full flex-col px-6 py-5">
                  <h2 className="flex items-center gap-2 text-[17px] font-semibold">
                    <TerminalSquare size={17} aria-hidden="true" />
                    Terminal
                  </h2>
                  <p className="mt-1 max-w-[72ch] text-[13px] text-ink-2">
                    A simulated shell. It accepts the commands listed by <kbd className="num">help</kbd> and returns recorded output. Anything else is refused; nothing you type is
                    executed.
                  </p>
                  <div
                    className="num mt-4 min-h-[220px] flex-1 overflow-y-auto rounded-[8px] bg-rail p-3.5 text-[12.5px] leading-relaxed text-rail-ink"
                    role="log"
                    aria-label="Terminal output"
                  >
                    {term.length === 0 ? <p className="text-rail-ink-2">Type help to list available commands.</p> : null}
                    {term.map((t, i) => (
                      <div key={i} className="mb-3">
                        <p>
                          <span className="text-rail-ink-2">{view.terminal!.host} $</span> {t.cmd}
                        </p>
                        <pre className="whitespace-pre-wrap">{t.out}</pre>
                      </div>
                    ))}
                  </div>
                  <form
                    className="mt-2 flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = e.currentTarget.elements.namedItem("cmd") as HTMLInputElement;
                      void runTerminal(f.value);
                      f.value = "";
                    }}
                  >
                    <label className="sr-only" htmlFor="cmd">
                      Command
                    </label>
                    <input id="cmd" name="cmd" list="cmds" autoComplete="off" spellCheck={false} disabled={paused} placeholder="Type a command, or help" className="field num" />
                    <datalist id="cmds">
                      {view.terminal.commands.map((c) => (
                        <option key={c.command} value={c.command} />
                      ))}
                    </datalist>
                    <button type="submit" className="btn btn-secondary" disabled={busy || paused}>
                      Run
                    </button>
                  </form>
                </div>
              ) : current ? (
                <article className="grid gap-x-6 px-6 py-5 xl:grid-cols-[1fr_200px]">
                  <div className="min-w-0">
                    <h2 className="text-[19px] font-semibold leading-snug">{current.title}</h2>
                    {current.summary ? <p className="mt-0.5 text-ink-2">{current.summary}</p> : null}
                    <div className="mt-5">
                      {docs[current.id] ? (
                        <ArtifactView artifact={docs[current.id]} />
                      ) : (
                        <p className="text-ink-2" role="status">
                          Opening the document
                        </p>
                      )}
                    </div>
                  </div>
                  {/* Provenance sits in the margin: where a document came from is part of reading it. */}
                  <aside className="mt-6 border-t border-line pt-4 xl:mt-0 xl:border-l xl:border-t-0 xl:pl-5 xl:pt-0" aria-label="Where this document comes from">
                    <dl className="space-y-3 text-[12.5px]">
                      <div>
                        <dt className="text-ink-3">Source</dt>
                        <dd className="num">{current.provenance.source}</dd>
                      </div>
                      <div>
                        <dt className="text-ink-3">Owner</dt>
                        <dd className="num">{current.provenance.owner}</dd>
                      </div>
                      <div>
                        <dt className="text-ink-3">As of</dt>
                        <dd className="num">{current.provenance.asOf}</dd>
                      </div>
                    </dl>
                  </aside>
                </article>
              ) : (
                <div className="mx-auto max-w-[62ch] px-6 py-10">
                  <h2 className="font-display text-[28px] leading-tight tracking-[-0.01em]">{view.objective}</h2>
                  <p className="mt-4 text-[15px] leading-relaxed text-ink-2">{view.brief}</p>
                  <p className="mt-6 text-[13.5px] text-ink-2">
                    Open a document from the left to begin. A hollow ring marks what you have not looked at yet. When you are ready, record your decision in the panel on the right.
                    About {view.estimatedMinutes} minutes.
                  </p>
                </div>
              )}
            </div>
            {appActions.length && !query ? (
              <div className="flex-none border-t border-line bg-surface px-4 py-2.5">
                <p className="mb-1.5 text-[12px] font-semibold text-ink-2">What you can do in {view.apps.find((a) => a.key === app)?.label}</p>
                <div className="flex flex-wrap gap-2">
                  {appActions.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      disabled={paused || (a.done && !a.repeatable)}
                      onClick={() => setPendingAction(a)}
                      className={a.kind === "authorize" ? "btn btn-danger btn-sm" : "btn btn-secondary btn-sm"}
                      title={a.description}
                    >
                      {a.label}
                      {a.done && !a.repeatable ? " (done)" : ""}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </Panel>
          <Separator className="w-1 bg-transparent transition-colors hover:bg-primary-soft data-[separator=active]:bg-primary" aria-label="Resize assistant panel" />

          <Panel defaultSize="29%" minSize="22%" maxSize="42%" className="flex min-w-0 flex-col border-l border-line bg-surface">
            <div role="tablist" aria-label="Session panels" className="flex flex-none border-b border-line">
              {(
                [
                  ["coworker", view.coworker.name],
                  ["decide", "Decide"],
                  ["timeline", "Timeline"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  role="tab"
                  type="button"
                  id={`tab-${k}`}
                  aria-selected={side === k}
                  aria-controls={`panel-${k}`}
                  onClick={() => setSide(k)}
                  className={clsx("h-10 flex-1 border-b-2 text-[13px] font-semibold", side === k ? "border-accent text-ink" : "border-transparent text-ink-2 hover:text-ink")}
                >
                  {label}
                </button>
              ))}
            </div>
            {/* The coworker stays mounted so a streaming reply survives switching tabs. */}
            <div role="tabpanel" id="panel-coworker" aria-labelledby="tab-coworker" hidden={side !== "coworker"} className="min-h-0 flex-1">
              <Coworker
                runId={runId}
                history={history}
                aiMode={aiMode}
                disabled={paused}
                bridge={{
                  view,
                  openArtifact,
                  onView: setView,
                  approve: async (actionId) => {
                    const out = await send({ type: "act", actionId, via: "coworker_proposal" });
                    return out ? `Done. ${out.notes.join(" ")}` : "That could not be carried out.";
                  },
                }}
              />
            </div>
            {side === "decide" ? (
              <div role="tabpanel" id="panel-decide" aria-labelledby="tab-decide" className="min-h-0 flex-1 overflow-y-auto">
                <Decide view={view} busy={busy} paused={paused} onSubmit={(d) => send({ type: "decide", ...d })} />
              </div>
            ) : null}
            {side === "timeline" ? (
              <div role="tabpanel" id="panel-timeline" aria-labelledby="tab-timeline" className="min-h-0 flex-1 overflow-y-auto p-4">
                <Timeline items={timeline} />
              </div>
            ) : null}
          </Panel>
        </Group>

        {paused ? (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[oklch(0.972_0.007_240/0.86)]">
            <div className="panel max-w-[420px] p-6 text-center shadow-float">
              <h2 className="text-[18px] font-semibold">Session paused</h2>
              <p className="mt-1 text-ink-2">Everything is saved. You can close this tab and come back; the simulated world waits for you.</p>
              <button type="button" className="btn btn-primary mt-4" disabled={busy} onClick={() => send({ type: "resume" })}>
                <Play size={14} aria-hidden="true" />
                Resume
              </button>
            </div>
          </div>
        ) : null}

        {toast ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex justify-center px-4">
            <div className="pointer-events-auto w-full max-w-[640px] shadow-float">
              <Notice tone={toast.tone === "bad" ? "bad" : "info"} title={toast.tone === "bad" ? "That did not go through" : "What happened"}>
                {toast.text}{" "}
                <button type="button" className="ml-1 underline" onClick={() => setToast(null)}>
                  Dismiss
                </button>
              </Notice>
            </div>
          </div>
        ) : null}
      </div>

      {/* Keyed by action so the input starts empty each time a different action is opened. */}
      <ActionDialog
        key={pendingAction?.id ?? "none"}
        action={pendingAction}
        busy={busy}
        onClose={() => setPendingAction(null)}
        onConfirm={async (input) => {
          const a = pendingAction!;
          const out = await send({ type: "act", actionId: a.id, input });
          if (out) setPendingAction(null);
        }}
      />
    </div>
  );
}

function ActionDialog({ action, busy, onClose, onConfirm }: { action: Action | null; busy: boolean; onClose: () => void; onConfirm: (input?: string | number) => void }) {
  const [value, setValue] = useState("");
  if (!action) return null;
  const spec = action.input;
  const ready =
    !spec ||
    (spec.type === "text" ? value.trim().length >= spec.minLength : spec.type === "choice" ? value !== "" : value !== "" && Number(value) >= spec.min && Number(value) <= spec.max);
  return (
    <Dialog.Root open onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[oklch(0.24_0.035_258/0.35)]" />
        <Dialog.Content className="fixed left-1/2 top-[16vh] z-50 w-[min(520px,calc(100vw-32px))] -translate-x-1/2 rounded-[10px] border border-line bg-surface p-5 shadow-float">
          <p className="text-[12px] font-semibold text-ink-2">{KIND_WORD[action.kind]}</p>
          <Dialog.Title className="text-[17px] font-semibold">{action.label}</Dialog.Title>
          <Dialog.Description className="mt-1 text-ink-2">{action.description}</Dialog.Description>
          <form
            className="mt-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (ready) onConfirm(spec ? (spec.type === "number" ? Number(value) : value) : undefined);
            }}
          >
            {spec?.type === "text" ? (
              <>
                <label htmlFor="act-in" className="mb-1.5 block text-[13px] font-semibold">
                  {spec.label}
                </label>
                <textarea id="act-in" rows={5} value={value} onChange={(e) => setValue(e.target.value)} className="field" aria-describedby="act-hint" />
                <p id="act-hint" className="mt-1 text-[12px] text-ink-3">
                  At least {spec.minLength} characters. {value.trim().length} so far.
                </p>
              </>
            ) : spec?.type === "choice" ? (
              <fieldset>
                <legend className="mb-1.5 text-[13px] font-semibold">{spec.label}</legend>
                <div className="space-y-1.5">
                  {spec.options.map((o) => (
                    <label
                      key={o.id}
                      className="flex cursor-pointer items-start gap-2.5 rounded-[6px] border border-line-strong p-2.5 has-[:checked]:border-primary has-[:checked]:bg-primary-soft"
                    >
                      <input type="radio" name="choice" value={o.id} checked={value === o.id} onChange={() => setValue(o.id)} className="mt-1 accent-[var(--primary)]" />
                      <span>{o.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : spec?.type === "number" ? (
              <>
                <label htmlFor="act-in" className="mb-1.5 block text-[13px] font-semibold">
                  {spec.label}
                </label>
                <div className="flex items-center gap-2">
                  <input id="act-in" type="number" min={spec.min} max={spec.max} step="any" value={value} onChange={(e) => setValue(e.target.value)} className="field num !w-32" />
                  <span className="text-ink-2">{spec.unit}</span>
                </div>
                <p className="mt-1 text-[12px] text-ink-3">
                  Between {spec.min} and {spec.max}.
                </p>
              </>
            ) : null}
            <p className="mt-4 text-[12.5px] text-ink-2">This changes the simulated company and is recorded on your timeline.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="btn btn-quiet" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className={action.kind === "authorize" ? "btn btn-danger" : "btn btn-primary"} disabled={!ready || busy}>
                {action.label}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Decide({
  view,
  busy,
  paused,
  onSubmit,
}: {
  view: LearnerView;
  busy: boolean;
  paused: boolean;
  onSubmit: (d: { optionId: string; rationale: string; confidence: number }) => void;
}) {
  const [optionId, setOptionId] = useState("");
  const [rationale, setRationale] = useState("");
  const [confidence, setConfidence] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const ready = optionId !== "" && rationale.trim().length >= 40 && confidence > 0;
  const labels = ["", "A guess", "Unsure", "Fairly sure", "Confident", "Certain"];
  return (
    <form
      className="p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) setConfirming(true);
      }}
    >
      <h2 className="text-[15px] font-semibold">{view.decision.prompt}</h2>
      <p className="mt-1 text-[12.5px] text-ink-2">More than one answer can be defensible. What matters is that yours follows from what you found.</p>
      <fieldset className="mt-4">
        <legend className="sr-only">Your decision</legend>
        <div className="space-y-2">
          {view.decision.options.map((o) => (
            <label
              key={o.id}
              className="flex cursor-pointer items-start gap-2.5 rounded-[8px] border border-line-strong p-3 has-[:checked]:border-primary has-[:checked]:bg-primary-soft"
            >
              <input type="radio" name="option" value={o.id} checked={optionId === o.id} onChange={() => setOptionId(o.id)} className="mt-1 accent-[var(--primary)]" />
              <span>
                <span className="block font-semibold">{o.label}</span>
                <span className="text-[13px] text-ink-2">{o.description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <label htmlFor="rationale" className="mb-1.5 mt-5 block text-[13px] font-semibold">
        {view.decision.rationalePrompt}
      </label>
      <textarea id="rationale" rows={6} value={rationale} onChange={(e) => setRationale(e.target.value)} className="field" aria-describedby="rationale-hint" />
      <p id="rationale-hint" className="mt-1 text-[12px] text-ink-3">
        {rationale.trim().length < 40
          ? `A couple of sentences at least (${40 - rationale.trim().length} more characters).`
          : "Your reasoning is kept with the session so a reviewer can read it."}
      </p>
      <fieldset className="mt-5">
        <legend className="text-[13px] font-semibold">How confident are you?</legend>
        <div className="mt-2 grid grid-cols-5 gap-1.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer rounded-[6px] border border-line-strong px-1 py-2 text-center has-[:checked]:border-primary has-[:checked]:bg-primary-soft">
              <input type="radio" name="confidence" value={n} checked={confidence === n} onChange={() => setConfidence(n)} className="sr-only" />
              <span className="num block text-[15px] font-medium">{n}</span>
              <span className="block text-[11px] leading-tight text-ink-2">{labels[n]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <button type="submit" className="btn btn-primary mt-5 w-full" disabled={!ready || busy || paused}>
        Submit decision
      </button>

      <Dialog.Root open={confirming} onOpenChange={setConfirming}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-[oklch(0.24_0.035_258/0.35)]" />
          <Dialog.Content className="fixed left-1/2 top-[22vh] z-50 w-[min(460px,calc(100vw-32px))] -translate-x-1/2 rounded-[10px] border border-line bg-surface p-5 shadow-float">
            <Dialog.Title className="text-[17px] font-semibold">Submit and end the session?</Dialog.Title>
            <Dialog.Description className="mt-1 text-ink-2">
              You chose: <strong className="text-ink">{view.decision.options.find((o) => o.id === optionId)?.label}</strong>. After this you will see what happened next and how
              your judgement held up. You cannot change the decision afterwards.
            </Dialog.Description>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className="btn btn-quiet" onClick={() => setConfirming(false)}>
                Keep working
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => {
                  setConfirming(false);
                  onSubmit({ optionId, rationale, confidence });
                }}
              >
                Submit decision
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </form>
  );
}
