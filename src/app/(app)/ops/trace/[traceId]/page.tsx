import { and, asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fmtDate, PageHeader } from "@/components/ui/basics";
import { can } from "@/server/auth/permissions";
import { requireActor } from "@/server/auth/session";
import { getDb, schema } from "@/server/db/client";

export const metadata = { title: "Trace" };

export default async function TracePage({ params }: { params: Promise<{ traceId: string }> }) {
  const { traceId } = await params;
  const actor = await requireActor();
  if (!can(actor, "aiops.view")) notFound();
  const db = await getDb();
  // Scoped by organization: a trace id from another tenant returns nothing.
  const spans = await db
    .select()
    .from(schema.traceSpans)
    .where(and(eq(schema.traceSpans.traceId, traceId), eq(schema.traceSpans.orgId, actor.orgId)))
    .orderBy(asc(schema.traceSpans.startedAt));
  if (!spans.length) notFound();
  const t0 = +spans[0].startedAt;
  const total = Math.max(1, +spans[spans.length - 1].startedAt + spans[spans.length - 1].durationMs - t0);
  const [scenario] = spans[0].scenarioId ? await db.select({ title: schema.scenarios.title }).from(schema.scenarios).where(eq(schema.scenarios.id, spans[0].scenarioId)) : [];

  return (
    <>
      <PageHeader
        title={`Trace ${traceId.slice(0, 12)}`}
        description={`${spans.length} operations${scenario ? ` in "${scenario.title}"` : ""}, starting ${fmtDate(spans[0].startedAt, true)} UTC. Attributes are metadata only; message text is never recorded.`}
        actions={
          <Link href="/ops" className="btn btn-secondary">
            Back to AI operations
          </Link>
        }
      />
      <div className="px-6 py-7 lg:px-8">
        <div className="panel overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th scope="col" className="!text-right">
                  Offset
                </th>
                <th scope="col">Operation</th>
                <th scope="col">Kind</th>
                <th scope="col" className="min-w-[180px]">
                  Position in session
                </th>
                <th scope="col" className="!text-right">
                  Duration
                </th>
                <th scope="col">Result</th>
                <th scope="col">Attributes</th>
              </tr>
            </thead>
            <tbody>
              {spans.map((s) => (
                <tr key={s.id}>
                  <td className="num text-right">+{Math.round((+s.startedAt - t0) / 1000)}s</td>
                  <td className="num">
                    {s.name}
                    {s.model ? (
                      <span className="block text-[11.5px] text-ink-3">
                        {s.provider}/{s.model} · {s.promptVersion}
                      </span>
                    ) : null}
                  </td>
                  <td className="capitalize">{s.kind}</td>
                  <td>
                    <div className="relative h-2 rounded-full bg-sunken" role="img" aria-label={`Starts ${Math.round((+s.startedAt - t0) / 1000)} seconds in`}>
                      <div
                        className="absolute h-full min-w-[4px] rounded-full bg-primary"
                        style={{ left: `${((+s.startedAt - t0) / total) * 100}%`, width: `${(s.durationMs / total) * 100}%` }}
                      />
                    </div>
                  </td>
                  <td className="num text-right">{s.durationMs} ms</td>
                  <td>{s.status === "ok" ? <span className="tag tag-good">OK</span> : <span className="tag tag-bad">{s.errorCategory ?? "Error"}</span>}</td>
                  <td className="num text-[12px] text-ink-2">
                    {Object.entries(s.attrs as Record<string, unknown>)
                      .map(([k, v]) => `${k}=${v}`)
                      .join("  ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
