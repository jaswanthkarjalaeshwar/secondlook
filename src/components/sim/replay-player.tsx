"use client";

import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { exploreFrom } from "@/app/actions";
import type { TimelineItem } from "@/server/sim/timeline";
import { Ring } from "../ui/basics";
import { Timeline } from "./timeline";

type Data = {
  timeline: TimelineItem[];
  available: { id: string; title: string; viewed: boolean }[];
  chat: { role: "user" | "assistant"; text: string }[];
  opening: string;
  coworker: string;
  criteria: { label: string; met: boolean; step: number | null; feedback: string }[];
};
type Feedback = { summary: string; strengths: string[]; gaps: string[]; outcome: string };
type Explore = { runId: string; lastSeq: number } | null;

/** Steps through a finished session. Everything shown is derived from the stored event log. */
export function ReplayPlayer({ data, initialStep, explore, feedback }: { data: Data; initialStep?: number; explore: Explore; feedback: Feedback }) {
  const seqs = data.timeline.map((t) => t.seq);
  const [index, setIndex] = useState(() => Math.max(0, initialStep ? seqs.findIndex((s) => s >= initialStep) : seqs.length - 1));
  const [playing, setPlaying] = useState(false);
  const active = seqs[index];
  const current = data.timeline[index];

  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(
      () => {
        if (index >= seqs.length - 1) setPlaying(false);
        else setIndex(index + 1);
      },
      index >= seqs.length - 1 ? 0 : 1100,
    );
    return () => clearTimeout(t);
  }, [playing, index, seqs.length]);

  const openedSoFar = new Set(data.timeline.filter((t) => t.seq <= active && t.kind === "view").map((t) => t.title.replace(/^Opened /, "")));
  const metSoFar = data.criteria.filter((c) => c.met && c.step !== null && c.step <= active);

  return (
    <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0">
        <div className="menu-panel material sticky top-[60px] z-10 flex flex-wrap items-center gap-3 !p-2.5">
          <button type="button" className="btn btn-secondary btn-icon btn-sm" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0} aria-label="Previous step">
            <ChevronLeft size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              if (index >= seqs.length - 1) setIndex(0);
              setPlaying((p) => !p);
            }}
          >
            {playing ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
            {playing ? "Pause" : index >= seqs.length - 1 ? "Play from start" : "Play"}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-icon btn-sm"
            onClick={() => setIndex((i) => Math.min(seqs.length - 1, i + 1))}
            disabled={index >= seqs.length - 1}
            aria-label="Next step"
          >
            <ChevronRight size={15} aria-hidden="true" />
          </button>
          <label className="flex min-w-[140px] flex-1 items-center gap-3 text-[12.5px] text-ink-2">
            <span className="sr-only">Step</span>
            <input
              type="range"
              min={0}
              max={seqs.length - 1}
              value={index}
              onChange={(e) => {
                setPlaying(false);
                setIndex(Number(e.target.value));
              }}
              className="w-full accent-[var(--fill)]"
            />
            <span className="num whitespace-nowrap" aria-live="polite">
              Step {index + 1} of {seqs.length}
            </span>
          </label>
        </div>
        <div className="panel mt-4 p-6">
          <p className="text-[13px] font-medium text-ink-2">At this step</p>
          <p className="mt-1 text-[21px] font-semibold leading-snug tracking-[-0.015em]">{current.title}</p>
          {current.detail ? <p className="mt-1 text-ink-2">{current.detail}</p> : null}
          {current.note ? <p className="mt-2 inline-block rounded-[8px] bg-sunken px-3 py-1.5 text-[13px]">{current.note}</p> : null}
          {explore ? (
            <form action={exploreFrom} className="mt-5 border-t border-line pt-4">
              <input type="hidden" name="runId" value={explore.runId} />
              <input type="hidden" name="seq" value={Math.min(active, explore.lastSeq)} />
              <button type="submit" className="btn btn-secondary btn-sm !h-auto min-h-[30px] !whitespace-normal py-1.5 text-left leading-snug">
                {active > explore.lastSeq ? "Explore an alternative from just before the decision" : "Explore an alternative from this step"}
              </button>
              <p className="mt-1.5 max-w-[62ch] text-[12.5px] text-ink-2">
                Opens a copy of the session as it stood at that point, for you to take a different path. This attempt, its score and your organization&apos;s reporting are not
                changed.
              </p>
            </form>
          ) : null}
        </div>
        <div className="mt-6">
          <Timeline items={data.timeline} active={active} />
        </div>
      </div>

      <aside className="space-y-4 self-start [&>section]:rounded-[18px] [&>section]:bg-surface [&>section]:p-5 [&>section]:shadow-card">
        <section aria-labelledby="rp-docs">
          <h2 id="rp-docs" className="title-3">
            Documents available{" "}
            <span className="num block text-[13px] font-normal tracking-normal text-ink-3">
              {openedSoFar.size} of {data.available.length} opened so far
            </span>
          </h2>
          <ul className="mt-2 space-y-1.5">
            {data.available.map((a) => (
              <li key={a.id} className="flex items-start gap-2 text-[13px]">
                <span className="mt-1">
                  <Ring seen={openedSoFar.has(a.title)} />
                </span>
                <span className={openedSoFar.has(a.title) ? undefined : "text-ink-2"}>{a.title}</span>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="rp-crit">
          <h2 id="rp-crit" className="title-3">
            Criteria satisfied so far{" "}
            <span className="num block text-[13px] font-normal tracking-normal text-ink-3">
              {metSoFar.length} of {data.criteria.length}
            </span>
          </h2>
          <ul className="mt-2 space-y-1.5">
            {data.criteria.map((c) => {
              const on = c.met && c.step !== null && c.step <= active;
              return (
                <li key={c.label} className="flex items-start gap-2 text-[13px]">
                  <span className="mt-1">
                    <Ring seen={on} label={on ? "Satisfied by this point" : c.met ? "Satisfied later" : "Not satisfied in this session"} />
                  </span>
                  <span className={on ? undefined : "text-ink-2"}>
                    {c.label}
                    {c.met ? "" : " (not met)"}
                    {index >= seqs.length - 1 ? <span className="block text-[12px] text-ink-2">{c.feedback}</span> : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
        <section aria-labelledby="rp-feedback">
          <h2 id="rp-feedback" className="title-3">
            Feedback
          </h2>
          <p className="mt-1 text-[13px] text-ink-2">Outcome: {feedback.outcome}</p>
          <p className="mt-1.5 text-[13px]">{feedback.summary}</p>
          {feedback.gaps.length ? (
            <>
              <h3 className="mt-3 text-[12.5px] font-semibold text-ink-2">Where to improve</h3>
              <ul className="mt-1 list-disc space-y-1 pl-4 text-[13px]">
                {feedback.gaps.map((g) => (
                  <li key={g}>{g}</li>
                ))}
              </ul>
            </>
          ) : null}
          {feedback.strengths.length ? (
            <>
              <h3 className="mt-3 text-[12.5px] font-semibold text-ink-2">What held up</h3>
              <ul className="mt-1 list-disc space-y-1 pl-4 text-[13px]">
                {feedback.strengths.map((g) => (
                  <li key={g}>{g}</li>
                ))}
              </ul>
            </>
          ) : null}
        </section>
        <section aria-labelledby="rp-chat">
          <h2 id="rp-chat" className="title-3">
            What {data.coworker} said
          </h2>
          <ol className="mt-2 space-y-2 text-[13px]">
            <li className="rounded-[14px] bg-sunken px-3.5 py-2.5">{data.opening}</li>
            {data.chat.map((m, i) => (
              <li key={i} className={m.role === "user" ? "rounded-[14px] bg-primary-soft px-3.5 py-2.5" : "rounded-[14px] bg-sunken px-3.5 py-2.5"}>
                <span className="block text-[11.5px] font-semibold text-ink-2">{m.role === "user" ? "Learner" : data.coworker}</span>
                {m.text}
              </li>
            ))}
          </ol>
        </section>
      </aside>
    </div>
  );
}
