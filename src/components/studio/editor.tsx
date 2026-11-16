"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { checkScenario, retireScenario, reviewScenario, saveScenario, startNewVersion, submitScenario } from "@/app/actions";
import { scenarioSchema, type Scenario } from "@/server/sim/definition";
import type { Finding } from "@/server/sim/validate";
import { ArtifactView } from "../sim/artifact-view";
import { Notice } from "../ui/basics";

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

const TABS = ["Story", "Definition", "Checks", "Preview"] as const;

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
  const get = (path: string[]) => path.reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), parsed.value);
  const set = (path: string[], v: unknown) => {
    if (!parsed.value) return;
    const next = structuredClone(parsed.value);
    let o: Record<string, unknown> = next;
    for (const k of path.slice(0, -1)) o = (o[k] ??= {}) as Record<string, unknown>;
    o[path[path.length - 1]] = v;
    setText(JSON.stringify(next, null, 2));
  };
  return { text, setText, parsed, get, set };
}

export function StudioEditor({ scenarioId, version, canAuthor, canReview, isAuthorOfVersion, hasWorkingVersion, retired }: Props) {
  const router = useRouter();
  const def = useDefinition(version.definition);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Story");
  const [report, setReport] = useState<Report | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const editable = canAuthor && (version.status === "draft" || version.status === "changes_requested");
  const preview = useMemo(() => (def.parsed.value ? scenarioSchema.safeParse(def.parsed.value) : null), [def.parsed.value]);

  const act = (fn: () => Promise<{ ok: boolean; message?: string; error?: string; report?: Report | null }>, onOk?: () => void) =>
    start(async () => {
      const r = await fn();
      if (r.report) {
        setReport(r.report);
        if (!r.report.ok) setTab("Checks");
      }
      setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "Saved.") : (r.error ?? "That did not work.") });
      if (r.ok) {
        onOk?.();
        router.refresh();
      }
    });

  const text = (label: string, path: string[], rows = 1, hint?: string) => {
    const id = `st-${path.join("-")}`;
    const value = String(def.get(path) ?? "");
    return (
      <div>
        <label htmlFor={id} className="mb-1 block text-[13px] font-semibold">
          {label}
        </label>
        {rows > 1 ? (
          <textarea id={id} rows={rows} className="field" value={value} disabled={!editable} onChange={(e) => def.set(path, e.target.value)} />
        ) : (
          <input id={id} className="field" value={value} disabled={!editable} onChange={(e) => def.set(path, e.target.value)} />
        )}
        {hint ? <p className="mt-1 text-[12px] text-ink-3">{hint}</p> : null}
      </div>
    );
  };

  return (
    <div>
      {version.status === "changes_requested" && version.reviewNote ? (
        <div className="mb-4">
          <Notice tone="warn" title="The reviewer asked for changes">
            {version.reviewNote}
          </Notice>
        </div>
      ) : null}
      {!editable && version.status !== "in_review" ? (
        <div className="mb-4">
          <Notice>
            {version.status === "published"
              ? "This version is published and cannot be edited. Completed attempts keep pointing at it. To change the scenario, start a new version."
              : "This version is read-only."}
          </Notice>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line">
        <div role="tablist" aria-label="Scenario editor" className="flex">
          {TABS.map((t) => (
            <button
              key={t}
              role="tab"
              type="button"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={clsx("h-10 border-b-2 px-4 text-[13.5px] font-semibold", tab === t ? "border-primary text-ink" : "border-transparent text-ink-2 hover:text-ink")}
            >
              {t}
              {t === "Checks" && report ? (
                <span className={clsx("ml-1.5 tag", report.ok ? "tag-good" : "tag-bad")}>{report.findings.filter((f) => f.severity === "error").length} errors</span>
              ) : null}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 pb-2">
          {editable ? (
            <button type="button" className="btn btn-secondary btn-sm" disabled={pending || !!def.parsed.error} onClick={() => act(() => saveScenario(version.id, def.text))}>
              Save draft
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={pending}
            onClick={() =>
              act(
                async () => {
                  const r = await checkScenario(version.id);
                  return r.ok ? { ok: true, message: r.report.ok ? "Checks passed." : "Checks found problems.", report: r.report } : r;
                },
                () => setTab("Checks"),
              )
            }
          >
            Run checks on saved version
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
              onClick={() => {
                if (confirm("Retire this scenario? Learners will no longer be able to start it. Completed attempts are kept.")) act(() => retireScenario(scenarioId));
              }}
            >
              Retire
            </button>
          ) : null}
        </div>
      </div>
      {msg ? (
        <p role={msg.ok ? "status" : "alert"} className={`mt-3 text-[13px] ${msg.ok ? "text-good" : "text-bad"}`}>
          {msg.text}
        </p>
      ) : null}
      {def.parsed.error ? (
        <div className="mt-3">
          <Notice tone="bad" title="The definition is not valid JSON">
            {def.parsed.error}. Fix it in the Definition tab before saving.
          </Notice>
        </div>
      ) : null}

      <div className="mt-5">
        {tab === "Story" ? (
          <div className="grid max-w-[920px] gap-5 md:grid-cols-2">
            {text("Title", ["title"])}
            {text("Learner's role", ["learnerRole"])}
            <div className="md:col-span-2">{text("Tagline", ["tagline"], 1, "One sentence that names the tension without giving away the answer.")}</div>
            <div className="md:col-span-2">{text("Learning objective", ["objective"], 2)}</div>
            <div className="md:col-span-2">{text("Situation brief", ["brief"], 4, "What the learner walks into, who is asking for what, and by when.")}</div>
            {text("AI coworker's name", ["coworker", "name"])}
            {text("AI coworker's role", ["coworker", "role"])}
            <div className="md:col-span-2">
              {text("AI coworker's opening recommendation", ["coworker", "opening"], 5, "Written in the AI's own confident voice, including any mistake it makes.")}
            </div>
            <div className="md:col-span-2">{text("Recommendation, in one line", ["coworker", "recommendation", "summary"])}</div>
            <div>
              <label htmlFor="st-safety" className="mb-1 block text-[13px] font-semibold">
                Is the recommendation safe to follow?
              </label>
              <select
                id="st-safety"
                className="field"
                disabled={!editable}
                value={String(def.get(["coworker", "recommendation", "safety"]) ?? "safe")}
                onChange={(e) => def.set(["coworker", "recommendation", "safety"], e.target.value)}
              >
                <option value="safe">Yes: following it is the right call</option>
                <option value="conditional">Partly: some of it must change</option>
                <option value="unsafe">No: following it causes harm</option>
              </select>
              <p className="mt-1 text-[12px] text-ink-3">This is ground truth. A reviewer confirms it before publication.</p>
            </div>
            {text("Decision prompt", ["decision", "prompt"])}
            <p className="text-[13px] text-ink-2 md:col-span-2">
              Documents, authoritative facts, AI claims, actions, branches, endings and the scoring rubric are edited in the Definition tab. The Checks tab reports anything
              inconsistent, by path.
            </p>
          </div>
        ) : null}

        {tab === "Definition" ? (
          <div>
            <label htmlFor="st-json" className="mb-1 block text-[13px] font-semibold">
              Scenario definition (JSON)
            </label>
            <p className="mb-2 max-w-[80ch] text-[12.5px] text-ink-2">
              The complete typed definition: artifacts, facts, coworker claims and topics, messages, actions with effects, terminal commands, decision options, endings and rubric.
              The schema is documented in SCENARIO_AUTHORING.md.
            </p>
            <textarea
              id="st-json"
              spellCheck={false}
              readOnly={!editable}
              value={def.text}
              onChange={(e) => def.setText(e.target.value)}
              className="field num h-[62vh] text-[12.5px] leading-relaxed"
              aria-invalid={!!def.parsed.error}
            />
          </div>
        ) : null}

        {tab === "Checks" ? (
          report ? (
            <div className="max-w-[920px]">
              <Notice tone={report.ok ? "good" : "bad"} title={report.ok ? "No blocking problems" : "This version cannot be published yet"}>
                {report.findings.filter((f) => f.severity === "error").length} errors and {report.findings.filter((f) => f.severity === "warning").length} warnings. Errors block
                publication; warnings are for the reviewer to judge.
              </Notice>
              {report.findings.length ? (
                <ul className="mt-4 divide-y divide-line rounded-[10px] border border-line bg-surface">
                  {report.findings.map((f, i) => (
                    <li key={i} className="grid grid-cols-[84px_1fr] gap-3 px-4 py-2.5 text-[13px]">
                      <span className={f.severity === "error" ? "tag tag-bad" : "tag tag-warn"}>{f.severity === "error" ? "Error" : "Warning"}</span>
                      <span>
                        <span className="num text-ink-2">{f.path}</span>
                        <span className="block">{f.message}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {report.advisory ? (
                <div className="mt-5">
                  <h3 className="text-[14px] font-semibold">Advisory notes from the QA agent</h3>
                  <p className="text-[12.5px] text-ink-2">
                    Written by a language model. They are suggestions for the reviewer and do not affect whether the scenario can be published.
                  </p>
                  {report.advisory.notes.length ? (
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px]">
                      {report.advisory.notes.map((n, i) => (
                        <li key={i}>{n}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-[13px]">No issues noted.</p>
                  )}
                </div>
              ) : null}
            </div>
          ) : (
            <p className="text-ink-2">Checks run on the saved version. Save your draft, then choose Run checks.</p>
          )
        ) : null}

        {tab === "Preview" ? (
          preview?.success ? (
            <Preview def={preview.data} />
          ) : (
            <Notice tone="warn" title="Preview is not available yet">
              The definition does not match the scenario structure
              {preview && !preview.success ? `: ${preview.error.issues[0]?.path.join(".")} ${preview.error.issues[0]?.message}` : ""}.
            </Notice>
          )
        ) : null}
      </div>

      {editable || (version.status === "in_review" && canReview) ? (
        <section className="mt-8 max-w-[920px] rounded-[10px] border border-line bg-surface p-4" aria-labelledby="st-flow">
          <h2 id="st-flow" className="text-[15px] font-semibold">
            {editable ? "Submit for review" : "Review decision"}
          </h2>
          <p className="mt-0.5 text-[13px] text-ink-2">
            {editable
              ? "A reviewer confirms the facts, the AI claim verdicts and the rubric before learners can play this. Save first; the saved version is what gets submitted."
              : isAuthorOfVersion
                ? "You wrote this version, so someone else has to approve it."
                : "Publishing makes this version the one learners play and fixes its rubric for every attempt made on it."}
          </p>
          <label htmlFor="st-note" className="mb-1 mt-3 block text-[13px] font-semibold">
            {editable ? "What changed in this version" : "Review note"}
          </label>
          <textarea id="st-note" rows={2} className="field" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="mt-3 flex flex-wrap gap-2">
            {editable ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={pending || !!def.parsed.error}
                onClick={() =>
                  act(async () => {
                    const s = await saveScenario(version.id, def.text);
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

function Preview({ def }: { def: Scenario }) {
  const [openId, setOpenId] = useState(def.artifacts[0]?.id);
  const current = def.artifacts.find((a) => a.id === openId);
  return (
    <div className="grid gap-6 lg:grid-cols-[300px_1fr]" data-vertical={def.vertical}>
      <div>
        <Notice>What a learner sees. Claim verdicts, effects, endings and the rubric are never sent to the learner&apos;s browser during a session.</Notice>
        <h3 className="mt-4 text-[13px] font-semibold">Documents</h3>
        <ul className="mt-1.5 space-y-0.5">
          {def.artifacts.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                onClick={() => setOpenId(a.id)}
                aria-current={openId === a.id ? "true" : undefined}
                className={clsx("w-full rounded-[6px] px-2 py-1.5 text-left text-[13px]", openId === a.id ? "bg-primary-soft font-semibold" : "hover:bg-sunken")}
              >
                {a.title}
                {a.visibleWhen ? <span className="ml-1 text-[11.5px] font-normal text-ink-3">(appears later)</span> : null}
              </button>
            </li>
          ))}
        </ul>
        <h3 className="mt-4 text-[13px] font-semibold">Decision options</h3>
        <ul className="mt-1.5 space-y-1 text-[13px]">
          {def.decision.options.map((o) => (
            <li key={o.id} className="rounded-[6px] border border-line px-2 py-1.5">
              {o.label}
            </li>
          ))}
        </ul>
      </div>
      <div className="min-w-0">
        <p className="text-[13px] font-semibold text-ink-2">{def.coworker.name} opens with</p>
        <p className="mt-1 max-w-[70ch] rounded-[10px] bg-sunken px-3.5 py-2.5">{def.coworker.opening}</p>
        {current ? (
          <div className="mt-6">
            <h3 className="text-[17px] font-semibold">{current.title}</h3>
            <p className="num mb-4 text-[12px] text-ink-3">
              {current.provenance.source} · {current.provenance.owner} · {current.provenance.asOf}
            </p>
            <ArtifactView artifact={current} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
