import { Empty, fmtDate, VerticalTag } from "./ui/basics";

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
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.id} className="panel">
          <details>
            <summary className="grid cursor-pointer list-none gap-3 px-4 py-3 md:grid-cols-[1.6fr_1fr_0.8fr_1fr] md:items-center">
              <span>
                <span className="block font-semibold">{r.title}</span>
                <span className="mt-1 flex flex-wrap items-center gap-2 text-[12.5px] text-ink-2">
                  <VerticalTag vertical={r.vertical} />
                  {r.mode === "assessment" ? "Scored assessment" : "Practice"}
                </span>
              </span>
              <span className="text-[13px]">
                <span className="text-ink-2">Assigned to </span>
                {r.targetLabel}
                <span className="text-ink-2"> ({r.targetType === "role" ? "job title" : r.targetType})</span>
              </span>
              <span className="num text-[13px]">{r.dueAt ? `Due ${fmtDate(r.dueAt)}` : "No due date"}</span>
              <span>
                <span className="flex justify-between text-[13px]">
                  <span>Completed</span>
                  <span className="num">
                    {r.completed} of {r.total}
                  </span>
                </span>
                <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-sunken" role="img" aria-label={`${r.completed} of ${r.total} completed`}>
                  <span className="block h-full rounded-full bg-good" style={{ width: `${(r.completed / r.total) * 100}%` }} />
                </span>
              </span>
            </summary>
            <ul className="grid gap-x-8 gap-y-1.5 border-t border-line px-4 py-3 sm:grid-cols-2 lg:grid-cols-3">
              {r.learners.map((l) => (
                <li key={l.name} className="flex items-center justify-between gap-3 text-[13px]">
                  <span>{l.name}</span>
                  <span className={`tag ${STATUS[l.status]?.[1] ?? ""}`}>{STATUS[l.status]?.[0] ?? l.status}</span>
                </li>
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ul>
  );
}
