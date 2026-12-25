import { ChevronRight } from "lucide-react";
import { Empty, fmtDate, VerticalTag } from "./ui/basics";
import { Bar } from "./ui/charts";

type Row = {
  id: string;
  title: string;
  vertical: string;
  mode: string;
  targetType: string;
  targetLabel: string;
  dueAt: Date | null;
  total: number;
  completed: number;
  inProgress: number;
  learners: { name: string; status: string }[];
};
const STATUS: Record<string, [string, string]> = { completed: ["Completed", "tag-good"], in_progress: ["In progress", "tag-primary"], assigned: ["Not started", ""] };

/** Completion tracking. Shows who has finished, never how they scored. */
export function AssignmentsTable({ rows }: { rows: Row[] }) {
  if (!rows.length) return <Empty title="Nothing assigned yet">Use the form above to assign a scenario to a department, team, job title or person.</Empty>;
  return (
    <ul className="panel rows">
      {rows.map((r) => (
        <li key={r.id}>
          <details className="group">
            <summary className="grid cursor-pointer list-none gap-x-6 gap-y-3 rounded-[18px] px-5 py-4 md:grid-cols-[1.5fr_1fr_1fr_16px] md:items-center [&::-webkit-details-marker]:hidden">
              <span className="min-w-0">
                <span className="title-3 block">{r.title}</span>
                <span className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
                  <VerticalTag vertical={r.vertical} />
                  {r.mode === "assessment" ? "Scored assessment" : "Practice"}
                </span>
              </span>
              <span className="text-[14px]">
                {r.targetLabel}
                <span className="text-ink-3"> ({r.targetType === "role" ? "job title" : r.targetType})</span>
                <span className="block text-[13px] text-ink-3">{r.dueAt ? `Due ${fmtDate(r.dueAt)}` : "No due date"}</span>
              </span>
              <span>
                <span className="flex justify-between text-[13px]">
                  <span className="text-ink-2">Completed</span>
                  <span className="num font-semibold">
                    {r.completed} of {r.total}
                  </span>
                </span>
                <Bar className="mt-2" n={r.completed} d={r.total} colour="var(--good)" label={`${r.completed} of ${r.total} completed`} />
              </span>
              <ChevronRight size={16} className="hidden text-ink-3 transition-transform group-open:rotate-90 md:block" aria-hidden="true" />
            </summary>
            <ul className="well mx-5 mb-5 grid gap-x-10 gap-y-2 px-5 py-4 sm:grid-cols-2 lg:grid-cols-3">
              {r.learners.map((l) => (
                <li key={l.name} className="flex items-center justify-between gap-3 text-[14px]">
                  <span>{l.name}</span>
                  <span className={`tag ${STATUS[l.status]?.[1] || "!bg-control"}`}>{STATUS[l.status]?.[0] ?? l.status}</span>
                </li>
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ul>
  );
}
