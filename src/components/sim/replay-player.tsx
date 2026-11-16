"use client";

import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";
import type { TimelineItem } from "@/server/sim/timeline";
import { Ring } from "../ui/basics";
import { Timeline } from "./timeline";

type Data = {
  timeline: TimelineItem[];
  available: { id: string; title: string; viewed: boolean }[];
  chat: { role: "user" | "assistant"; text: string }[];
  opening: string;
  coworker: string;
  criteria: { label: string; met: boolean; step: number | null }[];
};

/** Steps through a finished session. Everything shown is derived from the stored event log. */
export function ReplayPlayer({ data, initialStep }: { data: Data; initialStep?: number }) {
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
    <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div>
        <div className="panel sticky top-3 z-10 flex flex-wrap items-center gap-3 p-3">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0} aria-label="Previous step">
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
            className="btn btn-secondary btn-sm"
            onClick={() => setIndex((i) => Math.min(seqs.length - 1, i + 1))}
            disabled={index >= seqs.length - 1}
            aria-label="Next step"
          >
            <ChevronRight size={15} aria-hidden="true" />
          </button>
          <label className="flex min-w-[180px] flex-1 items-center gap-3 text-[12.5px] text-ink-2">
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
              className="w-full accent-[var(--primary)]"
            />
            <span className="num whitespace-nowrap" aria-live="polite">
              Step {index + 1} of {seqs.length}
            </span>
          </label>
        </div>
        <div className="panel mt-4 p-5">
          <p className="text-[12.5px] text-ink-2">At this step</p>
          <p className="mt-1 text-[18px] font-semibold leading-snug">{current.title}</p>
          {current.detail ? <p className="mt-1 text-ink-2">{current.detail}</p> : null}
          {current.note ? <p className="mt-2 inline-block rounded-[6px] bg-sunken px-2.5 py-1 text-[13px]">{current.note}</p> : null}
        </div>
        <div className="mt-6">
          <Timeline items={data.timeline} active={active} />
        </div>
      </div>

      <aside className="space-y-6">
        <section aria-labelledby="rp-docs">
          <h2 id="rp-docs" className="text-[14px] font-semibold">
            Documents available{" "}
            <span className="num font-normal text-ink-3">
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
          <h2 id="rp-crit" className="text-[14px] font-semibold">
            Criteria satisfied so far{" "}
            <span className="num font-normal text-ink-3">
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
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
        <section aria-labelledby="rp-chat">
          <h2 id="rp-chat" className="text-[14px] font-semibold">
            What {data.coworker} said
          </h2>
          <ol className="mt-2 space-y-2 text-[13px]">
            <li className="rounded-[8px] bg-sunken p-2.5">{data.opening}</li>
            {data.chat.map((m, i) => (
              <li key={i} className={m.role === "user" ? "rounded-[8px] border border-line p-2.5" : "rounded-[8px] bg-sunken p-2.5"}>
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
