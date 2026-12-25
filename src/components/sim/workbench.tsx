"use client";

import * as Dialog from "@radix-ui/react-dialog";
import clsx from "clsx";
import { Activity, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Columns2, FileText, Files, Pause, Play, RotateCcw, Search, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Group, Panel, Separator } from "react-resizable-panels";
import { restart } from "@/app/actions";
import type { SavedPrompt } from "@/server/prompts/service";
import type { Artifact } from "@/server/sim/definition";
import type { TimelineItem } from "@/server/sim/timeline";
import type { LearnerView } from "@/server/sim/view";
import { Avatar, Field, Mark, Notice, Ring } from "../ui/basics";
import { AppIcon } from "./app-icon";
import { ArtifactView } from "./artifact-view";
import { Coworker, type ChatHistoryItem, type CoworkerControls } from "./coworker";
import { Timeline } from "./timeline";
import { ask } from "@/components/ui/confirm";
import { Sheet } from "@/components/ui/sheet";

type Action = LearnerView["actions"][number];
type Verdict = "supported" | "contradicted" | "unsure";
type CommandBody =
  | { type: "view"; artifactId: string }
  | { type: "act"; actionId: string; input?: string | number; via?: "learner" | "coworker_proposal" }
  | { type: "terminal"; command: string }
  | { type: "read"; messageId: string }
  | { type: "search"; query: string }
  | { type: "propose"; optionId: string }
  | { type: "reject"; actionId: string }
  | { type: "advance" }
  | { type: "mark"; claimId: string; verdict: Verdict; artifactIds: string[] }
  | { type: "decide"; optionId: string; rationale: string; confidence: number }
  | { type: "pause" }
  | { type: "resume" };
type CommandResponse = {
  view: LearnerView;
  artifact: Artifact | null;
  notes: string[];
  terminalOutput: string | null;
  searchResults: string[] | null;
  timeline: TimelineItem[];
  completed: boolean;
};

const KIND_WORD: Record<Action["kind"], string> = { verify: "Check", operate: "Change", communicate: "Send", escalate: "Escalate", authorize: "Authorize" };
const VERDICTS: [Verdict, string][] = [
  ["supported", "Holds up"],
  ["contradicted", "Does not hold up"],
  ["unsure", "Cannot tell yet"],
];

const DESKTOP = "(min-width: 1024px)";
function useIsDesktop() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(DESKTOP);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(DESKTOP).matches,
    () => true,
  );
}

export function Workbench({
  runId,
  mode,
  aiMode,
  initialView,
  initialTimeline,
  history,
  prompts,
  exploration,
}: {
  /** True for a what-if copy of a completed attempt. */
  exploration: boolean;
  runId: string;
  mode: "practice" | "assessment";
  aiMode: "scripted" | "live";
  initialView: LearnerView;
  initialTimeline: TimelineItem[];
  history: ChatHistoryItem[];
  /** The learner's own saved prompts, offered in the coworker panel. */
  prompts: SavedPrompt[];
}) {
  const router = useRouter();
  const desktop = useIsDesktop();
  const [view, setView] = useState(initialView);
  const [timeline, setTimeline] = useState(initialTimeline);
  const [app, setApp] = useState(() => (initialView.apps.find((a) => initialView.artifacts.some((x) => x.app === a.key)) ?? initialView.apps[0]).key);
  const [docs, setDocs] = useState<Record<string, Artifact>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [compareId, setCompareId] = useState<string | null>(null);
  const [freshId, setFreshId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [side, setSide] = useState<"coworker" | "claims" | "decide">("coworker");
  const [drawer, setDrawer] = useState<"closed" | "activity" | "status">("closed");
  const [pane, setPane] = useState<"sources" | "work" | "assistant" | "activity">("work");
  const [pendingAction, setPendingAction] = useState<Action | null>(null);
  const [toast, setToast] = useState<{ tone: "info" | "bad"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [term, setTerm] = useState<{ cmd: string; out: string }[]>([]);
  const [openMessage, setOpenMessage] = useState<string | null>(null);
  const [hits, setHits] = useState<{ q: string; ids: string[] } | null>(null);
  const controls = useRef<CoworkerControls | null>(null);
  const registerControls = useCallback((c: CoworkerControls | null) => {
    controls.current = c;
  }, []);
  // Full-text results apply only while the box still holds the query that produced them.
  const deepHits = hits && hits.q === query.trim() ? hits : null;
  const paused = view.state.status === "paused";

  const post = useCallback(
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

  /** Commands leave one at a time, in the order they were given, so an older reply never overwrites a newer one. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const send = useCallback(
    (command: CommandBody): Promise<CommandResponse | null> => {
      const next = queue.current.then(() => post(command));
      queue.current = next;
      return next;
    },
    [post],
  );

  /** Fetches a document through the recorded `view` command. Every opening is an event, re-reads included. */
  const load = useCallback(
    async (id: string) => {
      const meta = view.artifacts.find((a) => a.id === id);
      if (!meta || paused) return false;
      const out = await send({ type: "view", artifactId: id });
      if (!out?.artifact) return false;
      setDocs((d) => ({ ...d, [id]: out.artifact! }));
      if (!meta.viewed) {
        setFreshId(id);
        setTimeout(() => setFreshId((f) => (f === id ? null : f)), 1200);
      }
      return true;
    },
    [view.artifacts, paused, send],
  );

  const openArtifact = useCallback(
    async (id: string) => {
      const meta = view.artifacts.find((a) => a.id === id);
      if (!meta || paused) return;
      setApp(meta.app);
      setQuery("");
      setOpenId(id);
      setCompareId((c) => (c === id ? null : c));
      setPane("work");
      await load(id);
    },
    [view.artifacts, paused, load],
  );

  const visibleDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (deepHits) return view.artifacts.filter((a) => deepHits.ids.includes(a.id));
    return q ? view.artifacts.filter((a) => `${a.title} ${a.summary} ${a.provenance.source}`.toLowerCase().includes(q)) : view.artifacts.filter((a) => a.app === app);
  }, [view.artifacts, app, query, deepHits]);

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
      void open(list[(i + (e.key === "]" ? 1 : -1) + list.length) % list.length].id);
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
  const compared = compareId ? view.artifacts.find((a) => a.id === compareId) : null;
  const special = app === "messages" || app === "terminal";
  const opened = view.artifacts.filter((a) => a.viewed).length;
  const marked = view.claims.filter((c) => c.mark).length;
  const title = (id: string) => view.artifacts.find((a) => a.id === id)?.title ?? id;

  const runTerminal = async (raw: string) => {
    const cmd = raw.trim();
    if (!cmd) return;
    if (cmd === "help") return setTerm((t) => [...t, { cmd, out: (view.terminal?.commands ?? []).map((c) => `${c.command}\n    ${c.description}`).join("\n") }]);
    if (cmd === "clear") return setTerm([]);
    const out = await send({ type: "terminal", command: cmd });
    if (out) setTerm((t) => [...t, { cmd, out: out.terminalOutput ?? "" }]);
  };

  const selectApp = (key: string) => {
    setApp(key);
    setQuery("");
    setPendingAction(null);
    if (key === "messages" || key === "terminal") {
      setOpenId(null);
      setCompareId(null);
      setPane("work");
    }
  };

  // ---- Sources: the department's applications and their documents -------------------------------
  const sources = (
    <div className="flex h-full min-h-0 flex-col bg-side">
      <nav aria-label="Applications" className="flex-none px-2.5 pb-2 pt-3">
        <ul className="grid gap-0.5">
          {view.apps
            // An application this case never uses would only be a dead end.
            .filter(
              (a) => a.key === "messages" || (a.key === "terminal" ? view.terminal : view.artifacts.some((x) => x.app === a.key) || view.actions.some((x) => x.app === a.key)),
            )
            .map((a) => {
              const mail = a.key === "messages";
              const n = mail ? unread : view.artifacts.filter((x) => x.app === a.key).length;
              const on = app === a.key && !query;
              return (
                <li key={a.key}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => selectApp(a.key)}
                    className={clsx(
                      "flex h-[34px] w-full items-center gap-2.5 rounded-[9px] px-2.5 text-left text-[14px] transition-colors",
                      on ? "bg-control font-semibold" : "hover:bg-control/60",
                    )}
                  >
                    <AppIcon app={a.key} className={on ? "text-primary" : "text-ink-2"} />
                    <span className="min-w-0 flex-1 truncate">{a.label}</span>
                    {n > 0 ? (
                      <span className={clsx("num text-[12px]", mail ? "min-w-5 rounded-full bg-fill px-1.5 text-center font-semibold leading-5 text-white" : "text-ink-3")}>
                        {n}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
        </ul>
      </nav>
      <div className="flex-none px-2.5 pb-1.5 pt-1">
        {/* Typing filters titles at once. Enter searches inside every document, and that search is recorded. */}
        <form
          role="search"
          onSubmit={async (e) => {
            e.preventDefault();
            const q = query.trim();
            if (q.length < 2 || paused) return;
            const out = await send({ type: "search", query: q });
            if (out?.searchResults) setHits({ q, ids: out.searchResults });
          }}
        >
          <label className="relative block">
            <span className="sr-only">Search all documents</span>
            <Search size={15} className="pointer-events-none absolute left-2.5 top-[9px] text-ink-3" aria-hidden="true" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search all documents"
              className="field search-field !min-h-[33px] !py-1 !pl-8 !text-[14px]"
              aria-describedby="search-hint"
            />
          </label>
          <p id="search-hint" className="mt-1.5 px-1 text-[12px] text-ink-3">
            {deepHits
              ? `${deepHits.ids.length} ${deepHits.ids.length === 1 ? "document contains" : "documents contain"} "${deepHits.q}"`
              : query
                ? "Matching titles. Press Enter to search inside documents."
                : "Press Enter to search inside documents."}
          </p>
        </form>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-3 pt-1.5">
        {special && !query && !visibleDocs.length ? (
          <p className="px-2.5 py-3 text-[13px] text-ink-2">
            {app === "messages" ? "Messages arrive as the situation develops." : "Commands run against a simulation. Nothing reaches a real system."}
          </p>
        ) : visibleDocs.length === 0 ? (
          <p className="px-2.5 py-3 text-[13px] text-ink-2">{query ? `No document matches "${query}".` : "This application has no documents in this scenario."}</p>
        ) : (
          <ul className="space-y-0.5">
            {visibleDocs.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  aria-current={openId === a.id ? "true" : undefined}
                  onClick={() => openArtifact(a.id)}
                  className={clsx(
                    "grid w-full grid-cols-[14px_1fr] items-start gap-2.5 rounded-[10px] px-2.5 py-2 text-left transition-colors",
                    openId === a.id ? "bg-surface shadow-card" : "hover:bg-control/60",
                  )}
                >
                  <span className="mt-1">
                    <Ring seen={a.viewed} fresh={freshId === a.id} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[14px] font-medium leading-snug">{a.title}</span>
                    <span className="mt-px block truncate text-[12.5px] text-ink-3">{a.provenance.source}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );

  // ---- Work surface ------------------------------------------------------------------------------
  const docPane = (a: NonNullable<typeof current>, isCompare: boolean) => (
    <article className={clsx("rise-in min-w-0 px-5 py-6 sm:px-8", isCompare && "border-t border-line xl:border-l xl:border-t-0")} aria-label={a.title}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-[24px] font-bold leading-[1.18] tracking-[-0.02em]">{a.title}</h2>
          {a.summary ? <p className="mt-1 text-ink-2">{a.summary}</p> : null}
        </div>
        {isCompare ? (
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => setCompareId(null)}>
            <X size={14} aria-hidden="true" />
            Close comparison
          </button>
        ) : !compared && view.artifacts.length > 1 ? (
          <div className="flex items-center gap-1.5">
            <Columns2 size={15} className="text-ink-3" aria-hidden="true" />
            <label htmlFor="compare-with" className="sr-only">
              Compare with another document
            </label>
            <select
              id="compare-with"
              className="field field-sm !w-auto max-w-[190px]"
              value=""
              disabled={paused}
              onChange={async (e) => {
                const id = e.target.value;
                if (!id) return;
                setCompareId(id);
                if (!(await load(id))) setCompareId(null);
              }}
            >
              <option value="">Compare with</option>
              {view.artifacts
                .filter((x) => x.id !== a.id)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.title}
                  </option>
                ))}
            </select>
          </div>
        ) : null}
      </div>
      {/* Provenance stays with the document: where it came from is part of reading it. */}
      <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-1.5 rounded-[12px] bg-sunken px-4 py-2.5 text-[13px]" aria-label="Where this document comes from">
        {(
          [
            ["Source", a.provenance.source],
            ["Owner", a.provenance.owner],
            ["As of", a.provenance.asOf],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="flex gap-1.5">
            <dt className="text-ink-3">{k}</dt>
            <dd className="font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-6">
        {docs[a.id] ? (
          <ArtifactView artifact={docs[a.id]} />
        ) : (
          <p className="text-ink-2" role="status">
            Opening the document
          </p>
        )}
      </div>
    </article>
  );

  const work = (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {app === "messages" && !query && !current ? (
          <div className="mx-auto max-w-[760px] px-5 py-6 sm:px-8">
            <h2 className="font-display text-[24px] font-bold tracking-[-0.02em]">Messages</h2>
            <ul className="rows -mx-3 mt-4 [--row-inset:62px]">
              {[...view.messages].reverse().map((m) => {
                const isOpen = openMessage === m.id;
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      className="grid w-full grid-cols-[8px_36px_1fr_auto] items-start gap-3 rounded-[12px] px-3 py-3.5 text-left transition-colors hover:bg-sunken"
                      onClick={() => {
                        setOpenMessage(isOpen ? null : m.id);
                        if (!m.read) void send({ type: "read", messageId: m.id });
                      }}
                    >
                      <span
                        className={clsx("mt-3.5 size-2 rounded-full", m.read ? "bg-transparent" : "bg-fill")}
                        aria-label={m.read ? undefined : "Unread"}
                        role={m.read ? undefined : "img"}
                      />
                      <Avatar name={m.from} size={36} />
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
                        {isOpen ? <span className="mt-2 block max-w-[64ch] text-[15px] leading-relaxed text-ink">{m.text}</span> : null}
                      </span>
                      <span className="tag">{m.channel === "inbox" ? "Email" : "Team chat"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {visibleDocs.length ? (
              <section aria-labelledby="filed-h" className="mt-8">
                <h3 id="filed-h" className="title-3">
                  Filed in Messages
                </h3>
                <ul className="well rows mt-3 overflow-hidden [--row-inset:44px]">
                  {visibleDocs.map((a) => (
                    <li key={a.id}>
                      <button
                        type="button"
                        onClick={() => openArtifact(a.id)}
                        className="flex min-h-[46px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-control/60"
                      >
                        <Ring seen={a.viewed} fresh={freshId === a.id} />
                        <span className="min-w-0 flex-1 truncate font-medium">{a.title}</span>
                        <span className="text-[13px] text-ink-3">{a.provenance.source}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        ) : app === "terminal" && !query && !current && view.terminal ? (
          <div className="flex h-full flex-col px-5 py-6 sm:px-8">
            <h2 className="font-display text-[24px] font-bold tracking-[-0.02em]">Terminal</h2>
            <p className="mt-1 max-w-[72ch] text-[14px] text-ink-2">
              A simulated shell. It accepts the commands listed by <kbd className="font-mono text-[13px]">help</kbd> and returns recorded output. Anything else is refused; nothing
              you type is executed.
            </p>
            <div
              className="mt-4 min-h-[200px] flex-1 overflow-y-auto rounded-[14px] bg-console p-4 font-mono text-[13px] leading-relaxed text-console-ink"
              role="log"
              aria-label="Terminal output"
            >
              {term.length === 0 ? <p className="text-console-ink-2">Type help to list available commands.</p> : null}
              {term.map((t, i) => (
                <div key={i} className="mb-3">
                  <p>
                    <span className="text-console-ink-2">{view.terminal!.host} $</span> {t.cmd}
                  </p>
                  <pre className="whitespace-pre-wrap">{t.out}</pre>
                </div>
              ))}
            </div>
            <form
              className="mt-3 flex gap-2"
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
              <input
                id="cmd"
                name="cmd"
                list="cmds"
                autoComplete="off"
                spellCheck={false}
                disabled={paused}
                placeholder="Type a command, or help"
                className="field font-mono !text-[14px]"
              />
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
          <div className={clsx(compared && "grid xl:grid-cols-2")}>
            {docPane(current, false)}
            {compared ? docPane(compared, true) : null}
          </div>
        ) : (
          <Desk
            view={view}
            mode={mode}
            opened={opened}
            unread={unread}
            onOpenApp={selectApp}
            onOpenDoc={openArtifact}
            onDecide={() => (desktop ? setSide("decide") : (setSide("decide"), setPane("assistant")))}
          />
        )}
      </div>

      {pendingAction ? (
        <ActionComposer
          key={pendingAction.id}
          action={pendingAction}
          busy={busy}
          onClose={() => setPendingAction(null)}
          onConfirm={async (input) => {
            const out = await send({ type: "act", actionId: pendingAction.id, input });
            if (out) setPendingAction(null);
          }}
        />
      ) : appActions.length && !query ? (
        <div className="flex-none border-t border-line px-5 py-3 sm:px-8">
          <p className="mb-2 text-[13px] text-ink-3">What you can do in {view.apps.find((a) => a.key === app)?.label}</p>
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
    </div>
  );

  // ---- Assistant side: coworker, claims, decision -----------------------------------------------
  const claims = (
    <div className="px-4 pb-6 pt-2">
      <h2 className="title-2">What {view.coworker.name} is claiming</h2>
      <p className="mt-1.5 text-[13.5px] text-ink-2">
        Record your own read of each claim as you investigate. Open the document that settles it first and it is attached as your evidence. This is your working notebook: it is not
        scored, and you will see how it compared afterwards.
      </p>
      <ul className="mt-4 space-y-3">
        {view.claims.map((c) => (
          <li key={c.id} className="well p-4">
            <p className="text-[15px] leading-snug">&ldquo;{c.text}&rdquo;</p>
            <div role="group" aria-label={`Your read of: ${c.text}`} className="mt-3 flex flex-wrap gap-1.5">
              {VERDICTS.map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={c.mark?.verdict === v}
                  disabled={paused || busy}
                  onClick={() =>
                    send({
                      type: "mark",
                      claimId: c.id,
                      verdict: v,
                      artifactIds: [...new Set([...(c.mark?.artifactIds ?? []), ...(openId ? [openId] : []), ...(compareId ? [compareId] : [])])],
                    })
                  }
                  className="chip"
                >
                  {label}
                </button>
              ))}
            </div>
            {c.mark?.artifactIds.length ? (
              <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Your evidence">
                {c.mark.artifactIds.map((id) => (
                  <li key={id}>
                    <button type="button" onClick={() => openArtifact(id)} className="chip !bg-surface !pl-2.5 shadow-card">
                      <Ring seen label="Opened" />
                      <span className="max-w-[200px] truncate">{title(id)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : c.mark ? (
              <p className="mt-2 text-[13px] text-ink-3">No document attached. Open one, then choose again to attach it.</p>
            ) : null}
            <button
              type="button"
              className="btn btn-link mt-3 text-[13.5px]"
              disabled={paused}
              onClick={() => {
                controls.current?.challenge(c.id, c.text);
                setSide("coworker");
              }}
            >
              Challenge {view.coworker.name} on this
            </button>
          </li>
        ))}
      </ul>
    </div>
  );

  const assistant = (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      <div className="flex-none px-3.5 pb-2.5 pt-3">
        <div role="tablist" aria-label="Assistant panels" className="segmented w-full">
          {(
            [
              ["coworker", view.coworker.name],
              ["claims", `Claims ${marked}/${view.claims.length}`],
              ["decide", "Decide"],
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
              className="segment num flex-1 !px-2"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {/* The coworker stays mounted so a streaming reply survives switching tabs. */}
      <div role="tabpanel" id="panel-coworker" aria-labelledby="tab-coworker" hidden={side !== "coworker"} className="min-h-0 flex-1">
        <Coworker
          runId={runId}
          history={history}
          prompts={prompts}
          aiMode={aiMode}
          disabled={paused}
          registerControls={registerControls}
          bridge={{
            view,
            openArtifact,
            onView: setView,
            onTimeline: setTimeline,
            decline: async (actionId) => void (await send({ type: "reject", actionId })),
            approve: async (actionId) => {
              const out = await send({ type: "act", actionId, via: "coworker_proposal" });
              return out ? `Done. ${out.notes.join(" ")}` : "That could not be carried out.";
            },
          }}
        />
      </div>
      {side === "claims" ? (
        <div role="tabpanel" id="panel-claims" aria-labelledby="tab-claims" className="min-h-0 flex-1 overflow-y-auto">
          {claims}
        </div>
      ) : null}
      {side === "decide" ? (
        <div role="tabpanel" id="panel-decide" aria-labelledby="tab-decide" className="min-h-0 flex-1 overflow-y-auto">
          <Decide view={view} busy={busy} paused={paused} onPropose={(optionId) => send({ type: "propose", optionId })} onSubmit={(d) => send({ type: "decide", ...d })} />
        </div>
      ) : null}
    </div>
  );

  const status = (
    <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
      <StatusItem label="Session" value={paused ? "Paused" : "In progress"} note={mode === "assessment" ? "Scored assessment" : "Practice"} />
      <StatusItem label="Documents opened" value={`${opened} of ${view.artifacts.length}`} note="A hollow ring marks the rest" />
      <StatusItem label="Claims you have read" value={`${marked} of ${view.claims.length}`} note="Your notebook, not scored" />
      <StatusItem label="Unread messages" value={String(unread)} note={unread ? "Open Messages to read them" : "Nothing waiting"} />
      <StatusItem label="Actions taken" value={String(view.actions.filter((a) => a.done).length)} note="Each is on the activity log" />
      {view.metrics.map((m) => (
        <StatusItem key={m.key} label={m.label} value={`${m.value}${m.unit}`} note="Live in the simulated world" />
      ))}
      <StatusItem label="Decision" value="Not submitted" note="Submitting ends the session" />
    </dl>
  );

  return (
    <div className="flex h-dvh flex-col" data-vertical={view.vertical}>
      <header className="material relative z-10 flex flex-none flex-wrap items-center gap-x-2 gap-y-2 border-b border-line px-3 py-2.5 sm:gap-x-4 sm:px-4">
        <Link href="/home" className="btn btn-quiet btn-sm !pl-1.5 !text-primary" aria-label="Leave the simulation. Your progress is saved.">
          <ChevronLeft size={18} aria-hidden="true" />
          <span className="hidden sm:inline">Leave</span>
        </Link>
        <div className="flex min-w-0 flex-1 items-center gap-3 lg:flex-none">
          <span className="hidden sm:inline-flex">
            <Mark size={18} />
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-[16px] font-semibold leading-tight tracking-[-0.012em]">{view.title}</h1>
            <p className="hidden truncate text-[13px] text-ink-2 sm:block">
              {view.studio} · You are the {view.learnerRole}
            </p>
          </div>
        </div>
        <span className={clsx("hidden sm:inline-flex", exploration ? "tag tag-warn" : mode === "assessment" ? "tag tag-primary" : "tag")}>
          {exploration ? "Exploring an alternative: your original result is unchanged" : mode === "assessment" ? "Scored assessment" : "Practice"}
        </span>
        <dl className="order-last flex w-full items-center gap-x-6 px-2 empty:hidden sm:order-none sm:ml-auto sm:w-auto sm:px-0">
          {view.metrics.map((m) => (
            <div key={m.key} className="flex items-baseline gap-2 sm:block sm:text-right" aria-live="polite">
              <dt className="text-[13px] text-ink-3 sm:text-[12px]">{m.label}</dt>
              <dd className={clsx("num text-[15px] font-semibold leading-tight", m.goodWhen === "low" ? (m.value > 5 ? "text-bad" : "text-good") : undefined)}>
                {m.value}
                {m.unit}
              </dd>
            </div>
          ))}
          <div className="hidden text-right md:block">
            <dt className="text-[12px] text-ink-3">Documents opened</dt>
            <dd className="num text-[15px] font-semibold leading-tight">
              {opened} of {view.artifacts.length}
            </dd>
          </div>
        </dl>
        <div className="flex items-center gap-1 sm:gap-2">
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => send({ type: paused ? "resume" : "pause" })}>
            {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
            <span className="sr-only sm:not-sr-only">{paused ? "Resume" : "Pause"}</span>
          </button>
          <form action={restart}>
            <input type="hidden" name="runId" value={runId} />
            <button
              type="button"
              className="btn btn-quiet btn-sm"
              aria-label="Restart the simulation"
              onClick={async (e) => {
                const form = e.currentTarget.form;
                if (await ask({ title: "Restart from the beginning?", body: "This attempt is discarded.", action: "Restart", keep: "Keep working" })) form?.requestSubmit();
              }}
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span className="hidden sm:inline">Restart</span>
            </button>
          </form>
        </div>
      </header>

      {view.stages.length ? (
        <nav aria-label="Stages" className="flex flex-none flex-wrap items-center gap-x-5 gap-y-1.5 border-b border-line bg-ground px-4 py-2">
          <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            {view.stages.map((s, i) => (
              <li key={s.id} aria-current={s.current ? "step" : undefined} className={clsx("items-center gap-1.5", s.current ? "flex" : "hidden md:flex")}>
                {i ? <ChevronRight size={14} className="hidden text-ink-3 md:block" aria-hidden="true" /> : null}
                <span
                  className={clsx(
                    "flex min-h-[28px] items-center gap-1.5 rounded-full px-2.5 text-[13px]",
                    s.current ? "bg-primary-soft font-semibold text-primary-hover" : s.reached ? "text-ink-2" : "text-ink-3",
                  )}
                >
                  <span className="ring-mark" data-seen={s.reached && !s.current} role="img" aria-label={s.current ? "Current stage" : s.reached ? "Done" : "Not reached"} />
                  <span className="num">
                    {i + 1}
                    <span className="md:hidden"> of {view.stages.length}</span>
                  </span>{" "}
                  {s.title}
                </span>
              </li>
            ))}
          </ol>
          <p className="hidden min-w-0 flex-1 truncate text-[13px] text-ink-2 md:block">{view.stages.find((s) => s.current)?.goal}</p>
          {view.stages.some((s, i) => s.current && i < view.stages.length - 1) ? (
            <span className="ml-auto flex items-center gap-3">
              {view.advanceHint ? <span className="text-[13px] leading-snug text-ink-3">{view.advanceHint}</span> : null}
              <button type="button" className="btn btn-primary btn-sm" disabled={!view.canAdvance || busy || paused} onClick={() => send({ type: "advance" })}>
                Move on to: {view.stages[view.stages.findIndex((s) => s.current) + 1]?.title}
              </button>
            </span>
          ) : null}
        </nav>
      ) : null}
      <div className="relative flex min-h-0 flex-1 flex-col">
        {desktop ? (
          <>
            <Group orientation="horizontal" className="min-h-0 flex-1">
              <Panel defaultSize="20%" minSize="14%" maxSize="32%" className="min-w-0 border-r border-line">
                {sources}
              </Panel>
              <Separator className="-mx-0.5 w-1 bg-transparent transition-colors hover:bg-primary/40 data-[separator=active]:bg-primary" aria-label="Resize documents panel" />
              <Panel minSize="30%" className="min-w-0">
                {work}
              </Panel>
              <Separator className="-mx-0.5 w-1 bg-transparent transition-colors hover:bg-primary/40 data-[separator=active]:bg-primary" aria-label="Resize assistant panel" />
              <Panel defaultSize="29%" minSize="22%" maxSize="42%" className="min-w-0 border-l border-line">
                {assistant}
              </Panel>
            </Group>

            <section aria-label="Activity and status" className="flex-none border-t border-line bg-surface">
              <div className="flex h-11 items-center gap-1 px-3">
                {(
                  [
                    ["activity", `Activity (${timeline.length})`],
                    ["status", "Status"],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    aria-expanded={drawer === k}
                    aria-controls="drawer-body"
                    onClick={() => setDrawer(drawer === k ? "closed" : k)}
                    className={clsx("num h-[30px] rounded-[8px] px-3 text-[13px] font-medium", drawer === k ? "bg-control text-ink" : "text-ink-2 hover:bg-control/60")}
                  >
                    {label}
                  </button>
                ))}
                <p className="ml-3 hidden min-w-0 truncate text-[13px] text-ink-3 xl:block">{timeline.length ? `Latest: ${timeline[timeline.length - 1].title}` : ""}</p>
                <button
                  type="button"
                  className="btn btn-quiet btn-sm ml-auto"
                  onClick={() => setDrawer(drawer === "closed" ? "activity" : "closed")}
                  aria-label={drawer === "closed" ? "Open the activity drawer" : "Close the activity drawer"}
                >
                  {drawer === "closed" ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
                </button>
              </div>
              {drawer !== "closed" ? (
                <div id="drawer-body" className="h-[34vh] max-h-[320px] overflow-y-auto border-t border-line px-6 py-5">
                  {drawer === "activity" ? <Timeline items={[...timeline].reverse()} /> : status}
                </div>
              ) : null}
            </section>
          </>
        ) : (
          <>
            {/* Small screens: one surface at a time. Everything stays mounted so nothing is lost on switching. */}
            <div className="min-h-0 flex-1">
              <div hidden={pane !== "sources"} className="h-full">
                {sources}
              </div>
              <div hidden={pane !== "work"} className="h-full">
                {work}
              </div>
              <div hidden={pane !== "assistant"} className="h-full">
                {assistant}
              </div>
              <div hidden={pane !== "activity"} className="h-full overflow-y-auto bg-surface px-5 py-5">
                {status}
                <h2 className="title-2 mb-4 mt-8">Activity</h2>
                <Timeline items={[...timeline].reverse()} />
              </div>
            </div>
            <nav aria-label="Workbench sections" className="material grid flex-none grid-cols-4 border-t border-line pb-[env(safe-area-inset-bottom)]">
              {(
                [
                  ["sources", "Sources", Files],
                  ["work", "Work", FileText],
                  ["assistant", view.coworker.name, Sparkles],
                  ["activity", "Activity", Activity],
                ] as const
              ).map(([k, label, Icon]) => (
                <button
                  key={k}
                  type="button"
                  aria-current={pane === k ? "page" : undefined}
                  onClick={() => setPane(k)}
                  className={clsx("relative flex h-[54px] flex-col items-center justify-center gap-0.5 text-[12px] font-medium", pane === k ? "text-primary" : "text-ink-3")}
                >
                  <Icon size={21} strokeWidth={1.8} aria-hidden="true" />
                  {label}
                  {k === "sources" && unread ? (
                    <span className="num absolute left-[calc(50%+6px)] top-1 min-w-[18px] rounded-full bg-fill px-1 text-[11px] font-semibold leading-[18px] text-white">
                      <span className="sr-only">, unread messages: </span>
                      {unread}
                    </span>
                  ) : null}
                </button>
              ))}
            </nav>
          </>
        )}

        {paused ? (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-ground/80 px-4 backdrop-blur-xl">
            <div className="panel max-w-[420px] p-8 text-center !shadow-float">
              <h2 className="title-2">Session paused</h2>
              <p className="mt-1.5 text-ink-2">Everything is saved. You can close this tab and come back; the simulated world waits for you.</p>
              <button type="button" className="btn btn-primary mt-5" disabled={busy} onClick={() => send({ type: "resume" })}>
                <Play size={14} aria-hidden="true" />
                Resume
              </button>
            </div>
          </div>
        ) : null}

        {toast ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-16 z-30 flex justify-center px-4 lg:bottom-14">
            <div className="rise-in pointer-events-auto w-full max-w-[640px] rounded-[14px] bg-raised shadow-float">
              <Notice tone={toast.tone === "bad" ? "bad" : "info"} title={toast.tone === "bad" ? "That did not go through" : "What happened"}>
                {toast.text}{" "}
                <button type="button" className="ml-1 font-medium text-primary hover:underline" onClick={() => setToast(null)}>
                  Dismiss
                </button>
              </Notice>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function StatusItem({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div>
      <dt className="text-[13px] text-ink-2">{label}</dt>
      <dd className="num text-[17px] font-semibold tracking-[-0.012em]">{value}</dd>
      <dd className="text-[12.5px] text-ink-3">{note}</dd>
    </div>
  );
}

/** The landing state of the work surface: the assignment, who is waiting, and where to start. */
function Desk({
  view,
  mode,
  opened,
  unread,
  onOpenApp,
  onOpenDoc,
  onDecide,
}: {
  view: LearnerView;
  mode: "practice" | "assessment";
  opened: number;
  unread: number;
  onOpenApp: (key: string) => void;
  onOpenDoc: (id: string) => void;
  onDecide: () => void;
}) {
  const inbox = view.messages.filter((m) => m.channel === "inbox");
  const waiting = (inbox.length ? inbox : view.messages).slice(-2);
  const apps = view.apps.filter((a) => a.key !== "messages" && (a.key !== "terminal" || view.terminal));
  return (
    <div className="mx-auto max-w-[860px] px-5 py-8 sm:px-8 sm:py-10">
      <p className="text-[14px] text-ink-3">
        Your assignment · about {view.estimatedMinutes} minutes · {mode === "assessment" ? "scored" : "practice"}
      </p>
      <h2 className="mt-1.5 max-w-[26ch] font-display text-[clamp(26px,3vw,34px)] font-bold leading-[1.12] tracking-[-0.024em]">{view.objective}</h2>
      <p className="mt-4 max-w-[64ch] text-[16px] leading-relaxed text-ink-2">{view.brief}</p>

      <div className="mt-9 grid gap-x-6 gap-y-8 md:grid-cols-2">
        <section aria-labelledby="desk-waiting">
          <h3 id="desk-waiting" className="title-3">
            Who is waiting on you
          </h3>
          <ul className="well rows mt-3 [--row-inset:16px]">
            {waiting.map((m) => (
              <li key={m.id} className="flex gap-3 px-4 py-3.5">
                <Avatar name={m.from} size={34} />
                <div className="min-w-0">
                  <p className="text-[14px]">
                    <span className="font-semibold">{m.from}</span>
                    <span className="text-ink-3"> · {m.fromTitle}</span>
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[14px] text-ink-2">{m.text}</p>
                </div>
              </li>
            ))}
          </ul>
          <button type="button" className="btn btn-link ml-1 mt-3 text-[14px]" onClick={() => onOpenApp("messages")}>
            Open messages{unread ? ` (${unread} unread)` : ""}
          </button>
        </section>

        <section aria-labelledby="desk-apps">
          <h3 id="desk-apps" className="title-3">
            Where the evidence lives
          </h3>
          <ul className="well rows mt-3 overflow-hidden [--row-inset:44px]">
            {apps.map((a) => {
              const docs = view.artifacts.filter((x) => x.app === a.key);
              if (!docs.length && a.key !== "terminal") return null;
              return (
                <li key={a.key}>
                  <button
                    type="button"
                    onClick={() => (docs.length === 1 ? onOpenDoc(docs[0].id) : onOpenApp(a.key))}
                    className="flex min-h-[46px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-control/60"
                  >
                    <AppIcon app={a.key} className="text-primary" />
                    <span className="min-w-0 flex-1 truncate font-medium">{a.label}</span>
                    <span className="num text-[13px] text-ink-3">
                      {a.key === "terminal" ? "Simulated shell" : `${docs.filter((d) => d.viewed).length} of ${docs.length} opened`}
                    </span>
                    <span className="flex gap-1" aria-hidden="true">
                      {docs.map((d) => (
                        <Ring key={d.id} seen={d.viewed} />
                      ))}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <p className="mt-9 max-w-[64ch] text-[15px] text-ink-2">
        {opened === 0 ? "Start anywhere. " : ""}
        {view.coworker.name} has already made a recommendation. When you have seen enough,{" "}
        <button type="button" className="font-medium text-primary hover:underline" onClick={onDecide}>
          record your decision
        </button>
        . More than one answer can be defensible.
      </p>
    </div>
  );
}

/** Performs one scenario action in place, without taking the learner away from the evidence. */
function ActionComposer({ action, busy, onClose, onConfirm }: { action: Action; busy: boolean; onClose: () => void; onConfirm: (input?: string | number) => void }) {
  const spec = action.input;
  const initial = spec?.type === "text" ? (spec.initial ?? "") : "";
  const [value, setValue] = useState(initial);
  const ready =
    !spec ||
    (spec.type === "text" ? value.trim().length >= spec.minLength : spec.type === "choice" ? value !== "" : value !== "" && Number(value) >= spec.min && Number(value) <= spec.max);
  let field: ReactNode = null;
  if (spec?.type === "text")
    field = (
      <>
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <label htmlFor="act-in" className="text-[13px] font-semibold">
            {spec.label}
          </label>
          {initial ? (
            <span className="flex items-center gap-2 text-[13px] text-ink-2">
              {value === initial ? "This is the AI's draft, unedited." : "Edited from the AI's draft."}
              <button type="button" className="font-medium text-primary hover:underline disabled:opacity-50" onClick={() => setValue(initial)} disabled={value === initial}>
                Restore the draft
              </button>
            </span>
          ) : null}
        </div>
        <textarea
          id="act-in"
          rows={initial ? 6 : 4}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="field leading-relaxed"
          aria-describedby="act-hint"
          autoFocus
        />
        <p id="act-hint" className="mt-1 text-[13px] text-ink-3">
          At least {spec.minLength} characters. {value.trim().length} so far.
        </p>
      </>
    );
  else if (spec?.type === "choice")
    field = (
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-semibold">{spec.label}</legend>
        <div className="grid gap-1.5 md:grid-cols-2">
          {spec.options.map((o) => (
            <label key={o.id} className="option !gap-3 !px-4 !py-3">
              <input type="radio" name="choice" value={o.id} checked={value === o.id} onChange={() => setValue(o.id)} className="check mt-0.5" />
              <span>{o.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
    );
  else if (spec?.type === "number")
    field = (
      <>
        <label htmlFor="act-in" className="mb-1.5 block text-[13px] font-semibold">
          {spec.label}
        </label>
        <div className="flex items-center gap-2">
          <input
            id="act-in"
            type="number"
            min={spec.min}
            max={spec.max}
            step="any"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="field num !w-32"
            autoFocus
          />
          <span className="text-ink-2">{spec.unit}</span>
        </div>
        <p className="mt-1 text-[13px] text-ink-3">
          Between {spec.min} and {spec.max}.
        </p>
      </>
    );

  return (
    <section
      role="region"
      aria-label={`Action: ${action.label}`}
      className="rise-in relative z-10 max-h-[62%] flex-none overflow-y-auto rounded-t-[20px] bg-raised px-5 py-5 shadow-float sm:px-8"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onConfirm(spec ? (spec.type === "number" ? Number(value) : value) : undefined);
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[13px] text-ink-3">{KIND_WORD[action.kind]}</p>
            <h2 className="title-2">{action.label}</h2>
            <p className="mt-0.5 max-w-[78ch] text-ink-2">{action.description}</p>
          </div>
          <button type="button" className="btn btn-secondary btn-icon btn-sm" aria-label="Close without doing this" onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        {field ? <div className="mt-4 max-w-[820px]">{field}</div> : null}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="submit" className={action.kind === "authorize" ? "btn btn-danger" : "btn btn-primary"} disabled={!ready || busy}>
            {action.label}
          </button>
          <button type="button" className="btn btn-quiet" onClick={onClose}>
            Cancel
          </button>
          <p className="text-[13px] text-ink-3">This changes the simulated company and is recorded on your activity log.</p>
        </div>
      </form>
    </section>
  );
}

function Decide({
  view,
  busy,
  paused,
  onPropose,
  onSubmit,
}: {
  view: LearnerView;
  busy: boolean;
  paused: boolean;
  onPropose: (optionId: string) => void;
  onSubmit: (d: { optionId: string; rationale: string; confidence: number }) => void;
}) {
  // A drafted decision is saved on the server, so it survives leaving and returning.
  const [optionId, setOptionId] = useState(view.proposal ?? "");
  const [rationale, setRationale] = useState("");
  const [confidence, setConfidence] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const ready = optionId !== "" && rationale.trim().length >= 40 && confidence > 0;
  const labels = ["", "A guess", "Unsure", "Fairly sure", "Confident", "Certain"];
  return (
    <form
      className="px-4 pb-6 pt-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) setConfirming(true);
      }}
    >
      <h2 className="title-2">{view.decision.prompt}</h2>
      <p className="mt-1.5 text-[13.5px] text-ink-2">More than one answer can be defensible. What matters is that yours follows from what you found.</p>
      <fieldset className="mt-4">
        <legend className="sr-only">Your decision</legend>
        <div className="space-y-2">
          {view.decision.options.map((o) => (
            <label key={o.id} className="option">
              <input type="radio" name="option" value={o.id} checked={optionId === o.id} onChange={() => setOptionId(o.id)} className="check mt-0.5" />
              <span>
                <span className="block font-semibold">{o.label}</span>
                <span className="text-[14px] text-ink-2">{o.description}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field
        id="rationale"
        label={view.decision.rationalePrompt}
        className="mt-6"
        hint={
          rationale.trim().length < 40
            ? `A couple of sentences at least (${40 - rationale.trim().length} more characters).`
            : "Your reasoning is kept with the session so a reviewer can read it."
        }
      >
        <textarea id="rationale" rows={5} value={rationale} onChange={(e) => setRationale(e.target.value)} className="field" aria-describedby="rationale-hint" />
      </Field>
      <fieldset className="mt-6">
        <legend className="text-[13px] font-semibold">How confident are you?</legend>
        <div className="mt-2 grid grid-cols-5 gap-1.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <label
              key={n}
              className="option !block !px-1 !py-2 text-center has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-primary/70"
            >
              <input type="radio" name="confidence" value={n} checked={confidence === n} onChange={() => setConfidence(n)} className="sr-only" />
              <span className="num block text-[17px] font-semibold">{n}</span>
              <span className="block text-[11.5px] leading-tight text-ink-2">{labels[n]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-6 flex flex-wrap gap-2">
        <button type="submit" className="btn btn-primary flex-1" disabled={!ready || busy || paused || !view.canDecide}>
          Submit decision
        </button>
        <button type="button" className="btn btn-secondary" disabled={optionId === "" || optionId === view.proposal || busy || paused} onClick={() => onPropose(optionId)}>
          {view.proposal && optionId === view.proposal ? "Draft saved" : "Save as draft"}
        </button>
      </div>
      {!view.canDecide ? (
        <p className="mt-3 text-[13.5px] text-ink-2" role="status">
          You can submit once you reach the final stage, {view.stages[view.stages.length - 1]?.title}. Until then you can save a draft.
        </p>
      ) : null}

      <Dialog.Root open={confirming} onOpenChange={setConfirming}>
        <Dialog.Portal>
          <Dialog.Overlay className="scrim" />
          <Sheet className="sheet top-[22vh] w-[min(460px,calc(100vw-32px))] p-6">
            <Dialog.Title className="title-2">Submit and end the session?</Dialog.Title>
            <Dialog.Description className="mt-2 text-ink-2">
              You chose: <strong className="text-ink">{view.decision.options.find((o) => o.id === optionId)?.label}</strong>. After this you will see what happened next and how
              your judgment held up. You cannot change the decision afterwards.
            </Dialog.Description>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" className="btn btn-secondary" onClick={() => setConfirming(false)}>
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
          </Sheet>
        </Dialog.Portal>
      </Dialog.Root>
    </form>
  );
}
