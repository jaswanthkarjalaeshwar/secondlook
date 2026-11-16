import Link from "next/link";
import { PrivacyControls } from "@/components/privacy-controls";
import { Empty, fmtDate, PageHeader, Section, Stat, VerticalTag } from "@/components/ui/basics";
import { Chart } from "@/components/ui/charts";
import type { CriterionResult } from "@/server/assessment/evaluate";
import { and, eq } from "drizzle-orm";
import { requireActor } from "@/server/auth/session";
import { getDb, schema } from "@/server/db/client";
import { recallForLearner } from "@/server/memory/learner";
import { countConversationTurns } from "@/server/memory/session";
import { listMyRuns } from "@/server/sim/service";

export const metadata = { title: "My progress" };

const RELIANCE_WORD: Record<string, string> = {
  appropriate_acceptance: "Appropriate acceptance",
  unsafe_acceptance: "Unsafe acceptance",
  unnecessary_rejection: "Unnecessary rejection",
  appropriate_rejection: "Appropriate rejection",
  appropriate_modification: "Appropriate modification",
};

export default async function ProgressPage() {
  const actor = await requireActor();
  const db = await getDb();
  const runs = (await listMyRuns(actor)).filter((r) => r.run.status === "completed" && r.score !== null);
  const assessments = await db
    .select()
    .from(schema.assessments)
    .where(and(eq(schema.assessments.userId, actor.userId), eq(schema.assessments.orgId, actor.orgId), eq(schema.assessments.exploration, false)));
  const memory = await recallForLearner(actor);
  const conversationTurns = await countConversationTurns(actor.orgId, actor.userId);

  const comp = new Map<string, { earned: number; possible: number }>();
  for (const a of assessments)
    for (const c of a.criteria as CriterionResult[]) {
      const row = comp.get(c.competency) ?? { earned: 0, possible: 0 };
      row.possible += c.weight;
      if (c.met) row.earned += c.weight;
      comp.set(c.competency, row);
    }
  const chronological = [...runs].reverse();
  const sound = runs.filter((r) => r.reliance === "appropriate_acceptance" || r.reliance === "appropriate_rejection" || r.reliance === "appropriate_modification").length;
  const calibrated = runs.filter((r) => (r.flags as { calibration?: string } | null)?.calibration === "calibrated").length;

  return (
    <>
      <PageHeader title="My progress" description="Your own results. Managers see team totals, not this page.">
        <dl className="mt-5 grid max-w-[760px] grid-cols-2 gap-y-4 sm:grid-cols-4">
          <Stat label="Sessions completed" value={runs.length} />
          <Stat
            label="Average score"
            value={runs.length ? Math.round((runs.reduce((n, r) => n + (r.score ?? 0), 0) / runs.length) * 10) / 10 : "None"}
            basis={runs.length ? `Across ${runs.length} sessions` : undefined}
          />
          <Stat label="Sound reliance calls" value={runs.length ? `${sound} of ${runs.length}` : "None"} basis="Accepted, rejected or modified appropriately" />
          <Stat label="Well-calibrated confidence" value={runs.length ? `${calibrated} of ${runs.length}` : "None"} basis="Confidence matched the outcome" />
        </dl>
      </PageHeader>
      <div className="px-6 py-7 lg:px-8">
        {runs.length === 0 ? (
          <Empty title="No completed sessions yet">Finish a simulation and your results, competency profile and replay links appear here.</Empty>
        ) : (
          <>
            <Section title="Score over time" description="Each completed session in order. Practice and assessment are both shown.">
              <div className="panel max-w-[760px] p-4">
                <Chart type="line" xLabel="Session" yLabel="Score" series={[{ name: "Score", points: chronological.map((r, i) => ({ x: `${i + 1}`, y: r.score ?? 0 })) }]} />
              </div>
            </Section>

            <Section title="Competency profile" description="Points earned out of points available, across every session you have completed.">
              <ul className="grid max-w-[860px] gap-x-10 gap-y-4 sm:grid-cols-2">
                {[...comp]
                  .sort((a, b) => a[1].earned / a[1].possible - b[1].earned / b[1].possible)
                  .map(([name, v]) => (
                    <li key={name}>
                      <div className="flex justify-between gap-3 text-[13.5px]">
                        <span>{name}</span>
                        <span className="num">
                          {v.earned} of {v.possible} ({Math.round((v.earned / v.possible) * 100)}%)
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-sunken" role="img" aria-label={`${name}: ${v.earned} of ${v.possible} points`}>
                        <div className="h-full rounded-full bg-primary" style={{ width: `${(v.earned / v.possible) * 100}%` }} />
                      </div>
                    </li>
                  ))}
              </ul>
            </Section>

            <Section title="History" description="Open any session to see its result or step through the replay.">
              <div className="panel overflow-x-auto">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th scope="col">Simulation</th>
                      <th scope="col">Workspace</th>
                      <th scope="col">Type</th>
                      <th scope="col">Completed</th>
                      <th scope="col">Reliance</th>
                      <th scope="col" className="!text-right">
                        Score
                      </th>
                      <th scope="col">
                        <span className="sr-only">Open</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {runs.map((r) => (
                      <tr key={r.run.id}>
                        <td className="font-semibold">{r.title}</td>
                        <td>
                          <VerticalTag vertical={r.vertical} />
                        </td>
                        <td>{r.run.mode === "assessment" ? "Assessment" : "Practice"}</td>
                        <td className="num whitespace-nowrap">{fmtDate(r.run.endedAt)}</td>
                        <td>{RELIANCE_WORD[r.reliance ?? ""] ?? ""}</td>
                        <td className="num text-right">{r.score}</td>
                        <td className="whitespace-nowrap text-right">
                          <Link className="underline" href={`/run/${r.run.id}/review`}>
                            Result
                          </Link>{" "}
                          ·{" "}
                          <Link className="underline" href={`/run/${r.run.id}/replay`}>
                            Replay
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>
          </>
        )}

        <Section title="Your data" description="What SecondLook keeps about you, and how to take it or clear it.">
          <div className="panel max-w-[760px] p-4">
            <h3 className="text-[14px] font-semibold">Coaching notes</h3>
            <p className="mt-0.5 text-[13px] text-ink-2">
              Short notes on which competencies to practise, derived from your results. They are used on your home page and in coaching text. They are never shown to anyone else
              and never given to the AI coworker.
            </p>
            {memory.length ? (
              <ul className="mt-3 flex flex-wrap gap-1.5">
                {memory.map((m) => (
                  <li key={m.id} className="tag">
                    {m.content}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-[13px] text-ink-2">No notes stored.</p>
            )}

            <h3 className="mt-5 text-[14px] font-semibold">Conversations</h3>
            <p className="mt-0.5 text-[13px] text-ink-2">
              Messages you exchange with the AI coworker are stored with that session so you can review them in the replay. They are scoped to one session, never shown to anyone else, never given to later
              sessions, and deleted when your organization&apos;s retention period ends.
            </p>
            <p className="mt-3 text-[13px] text-ink-2">
              {conversationTurns === 0
                ? "No conversation turns stored."
                : `${conversationTurns} stored conversation ${conversationTurns === 1 ? "turn" : "turns"} across your sessions.`}
            </p>

            <PrivacyControls notes={memory.length} conversationTurns={conversationTurns} />
          </div>
        </Section>
      </div>
    </>
  );
}
