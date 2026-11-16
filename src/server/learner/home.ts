import { myAssignments } from "../admin/service";
import type { Actor } from "../auth/permissions";
import { library } from "../content/service";
import { recallForLearner } from "../memory/learner";
import { listMyRuns } from "../sim/service";
import { fmtDay } from "./format";

/** Everything the learner-facing lists need, in one place, so pages stay thin. */
export async function learnerContext(actor: Actor) {
  const [lib, runs, assignments, memory] = await Promise.all([library(actor), listMyRuns(actor), myAssignments(actor), recallForLearner(actor)]);
  const open = new Map<string, string>();
  const last = new Map<string, { runId: string; score: number }>();
  for (const r of runs) {
    if ((r.run.status === "active" || r.run.status === "paused") && !open.has(r.run.scenarioId)) open.set(r.run.scenarioId, r.run.id);
    if (r.run.status === "completed" && r.score !== null && !last.has(r.run.scenarioId)) last.set(r.run.scenarioId, { runId: r.run.id, score: r.score });
  }
  const pending = new Map(
    assignments.filter((a) => a.status !== "completed").map((a) => [a.scenarioId, { id: a.assignmentId, mode: a.mode, due: a.dueAt ? fmtDay(a.dueAt) : null }]),
  );
  return { ...lib, runs, assignments, memory, open, last, pending };
}
