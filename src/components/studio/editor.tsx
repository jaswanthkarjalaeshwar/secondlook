"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { checkScenario, retireScenario, reviewScenario, saveScenario, startNewVersion, submitScenario } from "@/app/actions";
import { scenarioSchema, type Scenario } from "@/server/sim/definition";
import type { Finding } from "@/server/sim/validate";
import { ArtifactView } from "../sim/artifact-view";
import { Notice } from "../ui/basics";
import { DefinitionContext, type Path, type Ref, type Refs } from "./fields";
import { ActionsSection, CoworkerSection, DecisionSection, DocumentsSection, ScoringSection, StorySection } from "./sections";
import { ask } from "@/components/ui/confirm";

type Report = { ok: boolean; findings: Finding[]; advisory: { source: "model"; notes: string[] } | null };
type Props = {
  scenarioId: string;
  version: { id: string; version: number; status: string; definition: unknown; reviewNote: string | null; changeNote: string };
  canAuthor: boolean;
  canReview: boolean;
  isAuthorOfVersion: boolean;
  hasWorkingVersion: boolean;
  retired: boolean;
};

const FORMS = ["Story", "Documents", "AI coworker", "Actions", "Decision", "Scoring"] as const;
const TABS = [...FORMS, "Checks", "Preview", "JSON"] as const;
type Tab = (typeof TABS)[number];
const FORM: Record<(typeof FORMS)[number], () => ReactNode> = {
  Story: StorySection,
  Documents: DocumentsSection,
  "AI coworker": CoworkerSection,
  Actions: ActionsSection,
  Decision: DecisionSection,
  Scoring: ScoringSection,
};

/** Reads and writes one path in the definition without the caller handling JSON. */
function useDefinition(initial: unknown) {
  const [text, setText] = useState(() => JSON.stringify(initial, null, 2));
  const parsed = useMemo(() => {
    try {
      return { value: JSON.parse(text) as Record<string, unknown>, error: null as string | null };
    } catch (e) {
      return { value: null, error: (e as Error).message };
    }
  }, [text]);
  const get = <T,>(path: Path) =>
    path.reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string | number, unknown>)[k] : undefined), parsed.value) as T | undefined;
  const set = (path: Path, v: unknown) => {
    if (!parsed.value) return;
    const next = structuredClone(parsed.value);
    let o = next as Record<string | number, unknown>;
    for (const k of path.slice(0, -1)) o = (o[k] ??= {}) as Record<string | number, unknown>;
    const last = path[path.length - 1];
    if (v === undefined) delete o[last];
    else o[last] = v;
    setText(JSON.stringify(next, null, 2));
  };
  return { text, setText, parsed, get, set };
}

/** Everything a condition or a citation can point at, named the way the author named it. */
function refsOf(def: Record<string, unknown> | null): Refs {
  const d = (def ?? {}) as Partial<Scenario>;
  const list = <T extends { id: string }>(items: T[] | undefined, label: (x: T) => string): Ref[] =>
    (Array.isArray(items) ? items : []).map((x) => ({ id: x.id, label: label(x) }));
  const flags = new Set([
    ...(d.actions ?? []).flatMap((a) => (a.effects ?? []).flatMap((e) => e.setFlags ?? [])),
    ...(d.coworker?.topics ?? []).flatMap((t) => t.setFlags ?? []),
    ...(d.terminal?.commands ?? []).flatMap((c) => c.setFlags ?? []),
  ]);
  const metrics = new Set([...Object.keys(d.initialMetrics ?? {}), ...Object.keys(d.metricLabels ?? {})]);
  return {
    artifact: list(d.artifacts, (a) => a.title),
    action: list(d.actions, (a) => a.label),
    option: list(d.decision?.options, (o) => o.label),
    topic: list(d.coworker?.topics, (t) => (t.keywords ?? []).slice(0, 3).join(", ")),
    claim: list(d.coworker?.claims, (c) => c.text),
    command: list(d.terminal?.commands, (c) => c.command),
    stage: list(d.stages, (s) => s.title),
    character: list(d.characters, (c) => c.name),
    metric: [...metrics].map((id) => ({ id, label: d.metricLabels?.[id]?.label ?? id })),
    flag: [...flags].map((id) => ({ id, label: id.replaceAll("_", " ") })),
  };
}

/** Where a finding is fixed: the tab, and the list item to open there. */
function placeOf(path: string): { tab: Tab; open: string | null } {
  const [head, second, third] = path.split(".");
  const item = (list: string, i?: string) => (i !== undefined && /^\d+$/.test(i) ? `${list}.${i}` : null);
  if (["artifacts", "facts"].includes(head)) return { tab: "Documents", open: item(head, second) };
  if (head === "terminal") return { tab: "Documents", open: item("terminal.commands", third) };
  if (head === "coworker") return { tab: "AI coworker", open: item(`coworker.${second}`, third) };
  if (head === "actions") return { tab: "Actions", open: item(head, second) };
  if (head === "decision") return { tab: "Decision", open: item(`decision.${second}`, third) };
  if (head === "endings") return { tab: "Decision", open: item(head, second) };
  if (head === "rubric") return second === "acceptableDecisions" ? { tab: "Decision", open: null } : { tab: "Scoring", open: item(`rubric.${second}`, third) };
  if (["title", "tagline", "learnerRole", "objective", "brief", "difficulty", "competencies", "estimatedMinutes"].includes(head)) return { tab: "Story", open: null };
  if (["characters", "messages", "stages"].includes(head)) return { tab: "Story", open: item(head, second) };
  return { tab: "JSON", open: null };
}

export function StudioEditor({ scenarioId, version, canAuthor, canReview, isAuthorOfVersion, hasWorkingVersion, retired }: Props) {
  const router = useRouter();
  const def = useDefinition(version.definition);
  const [saved, setSaved] = useState(def.text);
  const [tab, setTab] = useState<Tab>("Story");
  const [open, setOpen] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const tabs = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const editable = canAuthor && (version.status === "draft" || version.status === "changes_requested");
  const dirty = editable && def.text !== saved;
  const refs = useMemo(() => refsOf(def.parsed.value), [def.parsed.value]);
  const preview = useMemo(() => (tab === "Preview" && def.parsed.value ? scenarioSchema.safeParse(def.parsed.value) : null), [tab, def.parsed.value]);

  // Closing the page with unsaved edits asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const act = (fn: () => Promise<{ ok: boolean; message?: string; error?: string; report?: Report | null }>, onOk?: () => void) =>
    start(async () => {
      const r = await fn();
      if (r.report) {
        setReport(r.report);
        if (!r.report.ok) setTab("Checks");
      }
      setMsg({ ok: r.ok && r.report?.ok !== false, text: r.ok ? (r.message ?? "Saved.") : (r.error ?? "That did not work.") });
      if (r.ok) {
        onOk?.();
        router.refresh();
      }
    });
  const save = async () => {
    const text = def.text;
    const r = await saveScenario(version.id, text);
    if (r.ok) setSaved(text);
    return r;
  };
  const errors = report?.findings.filter((f) => f.severity === "error").length ?? 0;
  const goTo = (path: string) => {
    const place = placeOf(path);
    setTab(place.tab);
    setOpen(place.open);
    // The item opens on the next paint; then bring it into view and put the keyboard there.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>("#st-panel details[open] > summary");
        el?.scrollIntoView({ block: "center" });
        el?.focus({ preventScroll: true });
      }),
    );
  };
  // Each tab starts at its top, not wherever the last one was scrolled to.
  const show = (t: Tab) => {
    setTab(t);
    setOpen(null);
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView();
  };
  const Form = (FORMS as readonly string[]).includes(tab) ? FORM[tab as (typeof FORMS)[number]] : null;

  return (
    <div>
      {version.status === "changes_requested" && version.reviewNote ? (
        <div className="mb-5">
          <Notice tone="warn" title="The reviewer asked for changes">
            {version.reviewNote}
          </Notice>
        </div>
      ) : null}
      {!editable && version.status !== "in_review" ? (
        <div className="mb-5">
          <Notice>
            {version.status === "published"
              ? "This version is published and cannot be edited. Completed attempts keep pointing at it. To change the scenario, start a new version."
              : "This version is read-only."}
          </Notice>
        </div>
      ) : null}

      <div ref={top} className="scroll-mt-[60px]" />
      <div className="material sticky top-[60px] z-20 -mx-5 border-b border-line px-5 py-3 sm:-mx-8 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            ref={tabs}
            role="tablist"
            aria-label="Scenario editor"
            className="segmented"
            onKeyDown={(e) => {
              const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
              if (!by) return;
              e.preventDefault();
              const next = (TABS.indexOf(tab) + by + TABS.length) % TABS.length;
              show(TABS[next]);
              (tabs.current?.children[next] as HTMLElement | undefined)?.focus();
            }}
          >
            {TABS.map((t) => (
              <button
                key={t}
                role="tab"
                type="button"
                className="segment"
                id={`st-tab-${t.replace(" ", "-")}`}
                aria-selected={tab === t}
                aria-controls="st-panel"
                tabIndex={tab === t ? 0 : -1}
                onClick={() => show(t)}
              >
                {t}
                {t === "Checks" && report ? <span className={clsx("ml-1.5 tag", report.ok ? "tag-good" : "tag-bad")}>{report.ok ? "Passed" : errors}</span> : null}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {editable ? (
              <>
                <span className="text-[13px] text-ink-3" role="status">
                  {dirty ? "Unsaved changes" : "Saved"}
                </span>
                <button type="button" className="btn btn-secondary btn-sm" disabled={pending || !!def.parsed.error} onClick={() => act(save)}>
                  Save draft
                </button>
              </>
            ) : null}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={pending || !!def.parsed.error}
              onClick={() =>
                act(
                  async () => {
                    if (dirty) {
                      const s = await save();
                      if (!s.ok) return s;
                    }
                    const r = await checkScenario(version.id);
                    return r.ok ? { ok: true, message: r.report.ok ? "Checks passed." : "Checks found problems.", report: r.report } : r;
                  },
                  () => show("Checks"),
                )
              }
            >
              {dirty ? "Save and check" : "Run checks"}
            </button>
            {version.status === "published" && canAuthor && !hasWorkingVersion ? (
              <button type="button" className="btn btn-primary btn-sm" disabled={pending} onClick={() => act(() => startNewVersion(scenarioId))}>
                Start a new version
              </button>
            ) : null}
            {version.status === "published" && canReview && !retired ? (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={pending}
                onClick={async () => {
                  if (await ask({ title: "Retire this scenario?", body: "Learners will no longer be able to start it. Completed attempts are kept.", action: "Retire" }))
                    act(() => retireScenario(scenarioId));
                }}
              >
                Retire
              </button>
            ) : null}
          </div>
        </div>
      </div>
      {msg ? (
        <p role={msg.ok ? "status" : "alert"} className={`mt-3 text-[14px] ${msg.ok ? "text-good" : "text-bad"}`}>
          {msg.text}
        </p>
      ) : null}
      {def.parsed.error ? (
        <div className="mt-4">
          <Notice tone="bad" title="The JSON is not valid">
            {def.parsed.error}. Fix it in the JSON tab before saving.
          </Notice>
        </div>
      ) : null}

      <div id="st-panel" role="tabpanel" aria-labelledby={`st-tab-${tab.replace(" ", "-")}`} className="mt-7">
        {Form && def.parsed.value ? (
          <DefinitionContext.Provider
            value={{
              get: def.get,
              set: def.set,
              editable,
              refs,
              open,
              setOpen,
              // Mentions of the id, leaving out the lines that define one.
              uses: (id) => def.text.split(JSON.stringify(id)).length - def.text.split(`"id": ${JSON.stringify(id)}`).length,
            }}
          >
            {/* A disabled fieldset makes every control inside it read only in one place. */}
            <fieldset disabled={!editable} className="min-w-0 max-w-[860px]">
              <legend className="sr-only">{tab}</legend>
              <div>
                <Form />
              </div>
            </fieldset>
          </DefinitionContext.Provider>
        ) : null}

        {tab === "JSON" ? (
          <div>
            <label htmlFor="st-json" className="mb-1.5 block text-[13px] font-semibold">
              Scenario definition (JSON)
            </label>
            <p className="mb-3 max-w-[72ch] text-[13.5px] text-ink-2">
              The whole scenario as data, for copying between organizations or editing in bulk. The other tabs edit this same text. SCENARIO_AUTHORING.md describes the structure.
            </p>
            <textarea
              id="st-json"
              spellCheck={false}
              readOnly={!editable}
              value={def.text}
              onChange={(e) => def.setText(e.target.value)}
              className="field h-[62vh] font-mono !text-[13px] leading-relaxed"
              aria-invalid={!!def.parsed.error}
            />
          </div>
        ) : null}

        {tab === "Checks" ? <Checks report={report} goTo={goTo} /> : null}

        {tab === "Preview" ? (
          preview?.success ? (
            <Preview def={preview.data} />
          ) : (
            <Notice tone="warn" title="Preview is not available yet">
              Something is still missing
              {preview && !preview.success ? ` at ${preview.error.issues[0]?.path.join(".")}: ${preview.error.issues[0]?.message}` : ""}.
            </Notice>
          )
        ) : null}
      </div>

      {editable || (version.status === "in_review" && canReview) ? (
        <section className="panel mt-12 max-w-[860px] p-6" aria-labelledby="st-flow">
          <h2 id="st-flow" className="text-[19px] font-semibold">
            {editable ? "Submit for review" : "Review decision"}
          </h2>
          <p className="mt-1 max-w-[68ch] text-[14px] text-ink-2">
            {editable
              ? "A reviewer confirms the facts, the AI claim verdicts and the scoring before learners can play this."
              : isAuthorOfVersion
                ? "You wrote this version, so someone else has to approve it."
                : "Publishing makes this version the one learners play and fixes its scoring for every attempt made on it."}
          </p>
          <label htmlFor="st-note" className="mb-1.5 mt-5 block text-[13px] font-semibold">
            {editable ? "What changed in this version" : "Review note"}
          </label>
          <textarea id="st-note" rows={2} className="field" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="mt-4 flex flex-wrap gap-2">
            {editable ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={pending || !!def.parsed.error}
                onClick={() =>
                  act(async () => {
                    const s = await save();
                    if (!s.ok) return s;
                    return submitScenario(version.id, note);
                  })
                }
              >
                Save and submit for review
              </button>
            ) : (
              <>
                <button type="button" className="btn btn-primary" disabled={pending || isAuthorOfVersion} onClick={() => act(() => reviewScenario(version.id, "publish", note))}>
                  Approve and publish
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={pending || !note.trim()}
                  onClick={() => act(() => reviewScenario(version.id, "request_changes", note))}
                >
                  Request changes
                </button>
              </>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function Checks({ report, goTo }: { report: Report | null; goTo: (path: string) => void }) {
  if (!report)
    return (
      <p className="well max-w-[860px] px-5 py-8 text-center text-ink-2">Run the checks to see whether every ending can be reached and nothing hidden is shown to learners.</p>
    );
  const count = (s: Finding["severity"]) => report.findings.filter((f) => f.severity === s).length;
  return (
    <div className="max-w-[860px]">
      <Notice tone={report.ok ? "good" : "bad"} title={report.ok ? "No blocking problems" : "This version cannot be published yet"}>
        {count("error")} errors and {count("warning")} warnings. Errors block publication; warnings are for the reviewer to judge.
      </Notice>
      {report.findings.length ? (
        <ul className="panel rows mt-5">
          {report.findings.map((f, i) => (
            <li key={i} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-4">
              <span className={f.severity === "error" ? "tag tag-bad" : "tag tag-warn"}>{f.severity === "error" ? "Error" : "Warning"}</span>
              <span className="min-w-0 flex-1 basis-[260px]">
                <span className="block">{f.message}</span>
                <span className="num block text-[12.5px] text-ink-3">{f.path}</span>
              </span>
              <button type="button" className="btn btn-link" onClick={() => goTo(f.path)} aria-label={`Show me: ${f.message}`}>
                Show me
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {report.advisory ? (
        <div className="mt-8">
          <h3 className="text-[17px] font-semibold">Notes from the QA agent</h3>
          <p className="mt-0.5 text-[13.5px] text-ink-2">
            Written by a language model. They are suggestions for the reviewer and do not affect whether the scenario can be published.
          </p>
          {report.advisory.notes.length ? (
            <ul className="mt-3 list-disc space-y-1 pl-5">
              {report.advisory.notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-3">No issues noted.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}

function Preview({ def }: { def: Scenario }) {
  const [openId, setOpenId] = useState(def.artifacts[0]?.id);
  const current = def.artifacts.find((a) => a.id === openId);
  return (
    <div className="grid gap-8 lg:grid-cols-[300px_1fr]" data-vertical={def.vertical}>
      <div>
        <Notice>What a learner sees. Claim verdicts, effects, endings and scoring are never sent to the learner&apos;s browser during a session.</Notice>
        <h3 className="mt-6 text-[13px] font-semibold">Documents</h3>
        <ul className="mt-2 space-y-0.5">
          {def.artifacts.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                onClick={() => setOpenId(a.id)}
                aria-current={openId === a.id ? "true" : undefined}
                className={clsx("w-full rounded-[10px] px-3 py-2 text-left text-[14px]", openId === a.id ? "bg-primary-soft font-semibold" : "hover:bg-sunken")}
              >
                {a.title}
                {a.visibleWhen ? <span className="ml-1 text-[12.5px] font-normal text-ink-3">appears later</span> : null}
              </button>
            </li>
          ))}
        </ul>
        <h3 className="mt-6 text-[13px] font-semibold">Decision options</h3>
        <ul className="panel rows mt-2 text-[14px]">
          {def.decision.options.map((o) => (
            <li key={o.id} className="px-4 py-2.5">
              {o.label}
            </li>
          ))}
        </ul>
      </div>
      <div className="min-w-0">
        <p className="text-[13px] font-semibold text-ink-2">{def.coworker.name} opens with</p>
        <p className="mt-1.5 max-w-[68ch] rounded-[18px] bg-sunken px-4 py-3">{def.coworker.opening}</p>
        {current ? (
          <div className="mt-8">
            <h3 className="text-[21px] font-semibold">{current.title}</h3>
            <p className="mb-5 text-[13px] text-ink-3">
              {current.provenance.source} · {current.provenance.owner} · {current.provenance.asOf}
            </p>
            <ArtifactView artifact={current} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
