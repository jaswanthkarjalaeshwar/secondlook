import Link from "next/link";
import { Empty, fmtDate, PageBody, PageHeader, Section, Stat, Stats, VerticalTag } from "@/components/ui/basics";
import { Bar, Chart } from "@/components/ui/charts";
import type { CriterionResult } from "@/server/assessment/evaluate";
import { and, eq } from "drizzle-orm";
import { requireActor } from "@/server/auth/session";
import { getDb, schema } from "@/server/db/client";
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
      <PageHeader
        title="My progress"
        description="Your own results. Managers see team totals, not this page."
        actions={
          <Link href="/settings#data" className="btn btn-secondary">
            Your data
          </Link>
        }
      />
      <PageBody>
        <Stats>
          <Stat label="Sessions completed" value={runs.length} />
          <Stat
            label="Average score"
            value={runs.length ? Math.round((runs.reduce((n, r) => n + (r.score ?? 0), 0) / runs.length) * 10) / 10 : "None"}
            basis={runs.length ? `Across ${runs.length} ${runs.length === 1 ? "session" : "sessions"}` : undefined}
          />
          <Stat label="Sound reliance calls" value={runs.length ? `${sound} of ${runs.length}` : "None"} basis="Accepted, rejected or modified appropriately" />
          <Stat label="Well-calibrated confidence" value={runs.length ? `${calibrated} of ${runs.length}` : "None"} basis="Confidence matched the outcome" />
        </Stats>
        {runs.length === 0 ? (
          <div className="mt-12">
            <Empty
              title="No completed sessions yet"
              action={
                <Link href="/library" className="btn btn-primary">
                  Open the library
                </Link>
              }
            >
              Finish a simulation and your results, competency profile and replay links appear here.
            </Empty>
          </div>
        ) : (
          <>
            <Section title="Score over time" description="Each completed session in order. Practice and assessment are both shown.">
              <div className="panel p-6">
                <Chart type="line" xLabel="Session" yLabel="Score" series={[{ name: "Score", points: chronological.map((r, i) => ({ x: `${i + 1}`, y: r.score ?? 0 })) }]} />
              </div>
            </Section>

            <Section title="Competency profile" description="Points earned out of points available, across every session you have completed.">
              <ul className="panel grid gap-x-12 gap-y-6 p-6 sm:grid-cols-2">
                {[...comp]
                  .sort((a, b) => a[1].earned / a[1].possible - b[1].earned / b[1].possible)
                  .map(([name, v]) => (
                    <li key={name}>
                      <div className="flex justify-between gap-3 text-[14px] font-medium">
                        <span>{name}</span>
                        <span className="num">
                          {v.earned} of {v.possible} ({Math.round((v.earned / v.possible) * 100)}%)
                        </span>
                      </div>
                      <Bar className="mt-2" n={v.earned} d={v.possible} label={`${name}: ${v.earned} of ${v.possible} points`} />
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
                          <Link className="btn btn-link mr-4" href={`/run/${r.run.id}/review`}>
                            Result
                          </Link>
                          <Link className="btn btn-link" href={`/run/${r.run.id}/replay`}>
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
      </PageBody>
    </>
  );
}
