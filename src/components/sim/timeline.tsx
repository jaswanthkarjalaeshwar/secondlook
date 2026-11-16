import clsx from "clsx";
import type { TimelineItem } from "@/server/sim/timeline";

const WORD: Record<TimelineItem["kind"], string> = {
  start: "Start",
  mark: "Your read",
  search: "Search",
  stage: "Stage",
  consequence: "Consequence",
  view: "Read",
  action: "Action",
  ask: "Asked AI",
  terminal: "Command",
  message: "Arrived",
  decision: "Decision",
  end: "Outcome",
  pause: "Session",
};

/** The event log as a readable list. Filled rings are things the learner did; hollow ones happened to them. */
export function Timeline({ items, active }: { items: TimelineItem[]; active?: number }) {
  if (items.length === 0) return <p className="text-[13px] text-ink-2">Nothing has happened yet.</p>;
  return (
    <ol className="relative">
      {items.map((it) => {
        const own =
          it.kind === "mark" ||
          it.kind === "search" ||
          it.kind === "stage" ||
          it.kind === "view" ||
          it.kind === "action" ||
          it.kind === "ask" ||
          it.kind === "terminal" ||
          it.kind === "decision";
        return (
          <li
            key={it.seq}
            className={clsx("relative grid grid-cols-[14px_1fr] gap-3 pb-4 last:pb-0", active !== undefined && it.seq > active && "opacity-35")}
            aria-current={active === it.seq ? "step" : undefined}
          >
            <span className="absolute bottom-0 left-[4.5px] top-3 w-px bg-line last:hidden" aria-hidden="true" />
            <span className={clsx("ring-mark relative mt-1", !own && "bg-surface")} data-seen={own} role="img" aria-label={own ? "You did this" : "This happened"} />
            <div className="min-w-0">
              <p className="text-[11.5px] text-ink-3">
                <span className="font-semibold text-ink-2">{WORD[it.kind]}</span> ·{" "}
                <time dateTime={it.at} className="num">
                  {new Date(it.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC" })}
                </time>
              </p>
              <p className={clsx("text-[13.5px] leading-snug", (it.kind === "decision" || it.kind === "end") && "font-semibold")}>{it.title}</p>
              {it.detail ? <p className="mt-0.5 text-[12.5px] text-ink-2">{it.detail}</p> : null}
              {it.note ? <p className="mt-1 inline-block rounded-[5px] bg-sunken px-2 py-0.5 text-[12px] text-ink-2">{it.note}</p> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
