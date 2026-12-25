import Link from "next/link";
import { beginRun } from "@/app/actions";
import { VERTICAL_LABEL } from "./ui/basics";

export type ScenarioCardData = {
  id: string;
  vertical: string;
  moduleCode: string;
  title: string;
  tagline: string;
  difficulty: string;
  estimatedMinutes: number;
  learnerRole: string;
};

/** One playable scenario. `resume` links to an unfinished session instead of starting another. */
export function ScenarioRow({
  s,
  resume,
  assignment,
  last,
  showVertical,
}: {
  s: ScenarioCardData;
  resume?: string;
  assignment?: { id: string; mode: "practice" | "assessment"; due: string | null };
  last?: { runId: string; score: number };
  showVertical?: boolean;
}) {
  return (
    <li id={s.id} className="grid gap-3 px-5 py-4 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-6" data-vertical={s.vertical}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h3 className="title-3">{s.title}</h3>
          {assignment ? (
            <span className={assignment.mode === "assessment" ? "tag tag-primary" : "tag"}>
              {assignment.mode === "assessment" ? "Assigned assessment" : "Assigned practice"}
              {assignment.due ? ` · due ${assignment.due}` : ""}
            </span>
          ) : null}
        </div>
        <p className="mt-0.5 text-ink-2">{s.tagline}</p>
        <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-ink-3">
          {showVertical ? (
            <>
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-accent" aria-hidden="true" />
                {VERTICAL_LABEL[s.vertical]}
              </span>
              <Dot />
            </>
          ) : null}
          <span className="num">{s.moduleCode}</span>
          <Dot />
          <span>{s.estimatedMinutes} minutes</span>
          <Dot />
          <span className="capitalize">{s.difficulty}</span>
          <Dot />
          <span>You play: {s.learnerRole}</span>
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {last ? (
          <Link href={`/run/${last.runId}/review`} className="btn btn-quiet btn-sm">
            Last result: <span className="num font-semibold">{last.score}</span>
          </Link>
        ) : null}
        {resume ? (
          <Link href={`/run/${resume}`} className="btn btn-primary btn-sm">
            Resume
          </Link>
        ) : (
          <form action={beginRun}>
            <input type="hidden" name="scenarioId" value={s.id} />
            <input type="hidden" name="mode" value={assignment?.mode ?? "practice"} />
            {assignment ? <input type="hidden" name="assignmentId" value={assignment.id} /> : null}
            <button type="submit" className={assignment ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm"}>
              {last ? "Play again" : assignment?.mode === "assessment" ? "Start assessment" : "Start"}
            </button>
          </form>
        )}
      </div>
    </li>
  );
}

const Dot = () => <span aria-hidden="true">·</span>;
