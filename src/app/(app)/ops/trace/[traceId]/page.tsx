import { and, asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fmtDate, PageHeader, Stat } from "@/components/ui/basics";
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
  const runId = spans.find((s) => s.runId)?.runId ?? null;

  const inputTokens = spans.reduce((n, s) => n + (s.inputTokens ?? 0), 0);
  const outputTokens = spans.reduce((n, s) => n + (s.outputTokens ?? 0), 0);
  const costUnknown = spans.some((s) => s.costState === "unknown");
  const cost = spans.reduce((n, s) => n + (s.costUsd ?? 0), 0);
  const failures = spans.filter((s) => s.status === "error").length;
  const agents = [...new Set(spans.map((s) => s.agent).filter((a): a is string => !!a))];

  // Rebuild the hierarchy the runtime wrote through parentId. A span whose parent is outside
  // this trace (for example because of retention) is shown at the root instead of being dropped.
  const ids = new Set(spans.map((s) => s.id));
  const byParent = new Map<string, typeof spans>();
  for (const s of spans) {
    if (!s.parentId) continue;
    byParent.set(s.parentId, [...(byParent.get(s.parentId) ?? []), s]);
  }
  const ordered: { span: (typeof spans)[number]; depth: number }[] = [];
  const seen = new Set<string>();
  const walk = (span: (typeof spans)[number], depth: number) => {
    if (seen.has(span.id)) return;
    seen.add(span.id);
    ordered.push({ span, depth });
    for (const child of [...(byParent.get(span.id) ?? [])].sort((a, b) => +a.startedAt - +b.startedAt)) walk(child, depth + 1);
  };
  const roots = spans.filter((s) => !s.parentId || !ids.has(s.parentId)).sort((a, b) => +a.startedAt - +b.startedAt);
  for (const root of roots) walk(root, 0);
  // Defensive: a malformed parent cycle must not hide spans from the operator.
  for (const span of spans) if (!seen.has(span.id)) walk(span, 0);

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
      >
        <dl className="mt-5 grid max-w-[900px] grid-cols-2 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Operations" value={spans.length} />
          <Stat label="Failures" value={failures} tone={failures ? "bad" : undefined} />
          <Stat label="Tokens in" value={inputTokens.toLocaleString("en-US")} />
          <Stat label="Tokens out" value={outputTokens.toLocaleString("en-US")} />
          <Stat label="Cost" value={costUnknown ? "Unknown" : `$${cost.toFixed(4)}`} basis={costUnknown ? "A model in this trace has no price" : "Estimated"} />
          <Stat label="Agents" value={agents.length ? agents.join(", ") : "None"} />
        </dl>
        {runId ? (
          <p className="mt-3 text-[12.5px] text-ink-2">
            Session run: <span className="num">{runId}</span>
          </p>
        ) : null}
      </PageHeader>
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
                <th scope="col">Agent</th>
                <th scope="col" className="min-w-[180px]">
                  Position in session
                </th>
                <th scope="col" className="!text-right">
                  Duration
                </th>
                <th scope="col" className="!text-right">
                  Tokens in / out
                </th>
                <th scope="col" className="!text-right">
                  Cost
                </th>
                <th scope="col">Result</th>
                <th scope="col">Attributes</th>
              </tr>
            </thead>
            <tbody>
              {ordered.map(({ span: s, depth }) => (
                <tr key={s.id}>
                  <td className="num text-right">+{Math.round((+s.startedAt - t0) / 1000)}s</td>
                  <td className="num">
                    <span style={{ paddingLeft: `${depth * 16}px` }} className={depth ? "inline-block border-l border-line pl-2" : undefined}>
                      {s.name}
                    </span>
                    {s.model ? (
                      <span className="block text-[11.5px] text-ink-3">
                        {s.provider}/{s.model} · {s.promptVersion}
                      </span>
                    ) : null}
                  </td>
                  <td className="capitalize">{s.kind}</td>
                  <td>{s.agent ?? ""}</td>
                  <td>
                    <div className="relative h-2 rounded-full bg-sunken" role="img" aria-label={`Starts ${Math.round((+s.startedAt - t0) / 1000)} seconds in`}>
                      <div
                        className="absolute h-full min-w-[4px] rounded-full bg-primary"
                        style={{ left: `${((+s.startedAt - t0) / total) * 100}%`, width: `${(s.durationMs / total) * 100}%` }}
                      />
                    </div>
                  </td>
                  <td className="num text-right">{s.durationMs} ms</td>
                  <td className="num text-right">{s.inputTokens === null && s.outputTokens === null ? "" : `${s.inputTokens ?? 0} / ${s.outputTokens ?? 0}`}</td>
                  <td className="num text-right">{s.costState === "unknown" ? "Unknown" : s.costState === "none" ? "" : `$${(s.costUsd ?? 0).toFixed(4)}`}</td>
                  <td>{s.status === "ok" ? <span className="tag tag-good">OK</span> : <span className="tag tag-bad">{s.errorCategory ?? "Error"}</span>}</td>
                  <td className="num text-[12px] text-ink-2">
                    {Object.entries((s.attrs ?? {}) as Record<string, unknown>)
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
