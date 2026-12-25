import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Empty, fmtDate, Notice, PageHeader, Section, Stat } from "@/components/ui/basics";
import { Chart } from "@/components/ui/charts";
import { configuredProvider, runtimeMode } from "@/server/ai/gateway";
import { opsSummary } from "@/server/analytics/metrics";
import { can } from "@/server/auth/permissions";
import { requireActor } from "@/server/auth/session";
import { getDb, schema } from "@/server/db/client";

export const metadata = { title: "AI operations" };

export default async function OpsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; agent?: string; model?: string; provider?: string; scenario?: string; status?: string; error?: string }>;
}) {
  const actor = await requireActor();
  if (!can(actor, "aiops.view")) notFound();
  const sp = await searchParams;
  const days = [1, 7, 30, 60].includes(Number(sp.days)) ? Number(sp.days) : 30;
  const db = await getDb();
  const scenarios = await db.select({ id: schema.scenarios.id, title: schema.scenarios.title }).from(schema.scenarios).where(eq(schema.scenarios.orgId, actor.orgId));
  const [org] = await db.select().from(schema.organizations).where(eq(schema.organizations.id, actor.orgId));
  const s = await opsSummary(actor, {
    days,
    agent: sp.agent || undefined,
    model: sp.model || undefined,
    provider: sp.provider || undefined,
    scenarioId: sp.scenario || undefined,
    status: sp.status || undefined,
    error: sp.error || undefined,
  });
  const mode = runtimeMode();
  const provider = configuredProvider();
  const tokens = s.byModel.reduce((n, m) => n + m.inputTokens + m.outputTokens, 0);
  const costUnknown = s.byModel.some((m) => m.costState === "unknown");
  const cost = s.byModel.reduce((n, m) => n + (m.costUsd ?? 0), 0);

  return (
    <>
      <PageHeader
        title="AI operations"
        description={`Every model call, tool execution, evaluation and memory operation in ${org.name}, from the trace store. Records are kept for ${org.settings.traceRetentionDays} days. Learner messages and model output are not stored in traces.`}
      >
        <form action="/ops" className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="o-d" className="mb-1 block text-[12.5px] font-semibold">
              Time range
            </label>
            <select id="o-d" name="days" defaultValue={String(days)} className="field !w-40">
              <option value="1">Last 24 hours</option>
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="60">Last 60 days</option>
            </select>
          </div>
          <div>
            <label htmlFor="o-a" className="mb-1 block text-[12.5px] font-semibold">
              Agent
            </label>
            <select id="o-a" name="agent" defaultValue={sp.agent ?? ""} className="field !w-40">
              <option value="">All agents</option>
              {s.agents.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="o-p" className="mb-1 block text-[12.5px] font-semibold">
              Provider
            </label>
            <select id="o-p" name="provider" defaultValue={sp.provider ?? ""} className="field !w-40">
              <option value="">All providers</option>
              {s.providers.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="o-m" className="mb-1 block text-[12.5px] font-semibold">
              Model
            </label>
            <select id="o-m" name="model" defaultValue={sp.model ?? ""} className="field !w-44">
              <option value="">All models</option>
              {s.models.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="o-s" className="mb-1 block text-[12.5px] font-semibold">
              Simulation
            </label>
            <select id="o-s" name="scenario" defaultValue={sp.scenario ?? ""} className="field !w-64">
              <option value="">All simulations</option>
              {scenarios.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="o-st" className="mb-1 block text-[12.5px] font-semibold">
              Result
            </label>
            <select id="o-st" name="status" defaultValue={sp.status ?? ""} className="field !w-36">
              <option value="">Any</option>
              <option value="ok">Succeeded</option>
              <option value="error">Failed</option>
            </select>
          </div>
          <div>
            <label htmlFor="o-e" className="mb-1 block text-[12.5px] font-semibold">
              Error category
            </label>
            <select id="o-e" name="error" defaultValue={sp.error ?? ""} className="field !w-48">
              <option value="">Any error</option>
              {s.errorCategories.map((e) => (
                <option key={e} value={e}>
                  {e}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn btn-secondary">
            Apply
          </button>
        </form>
      </PageHeader>
      <div className="px-6 py-7 lg:px-8">
        <div className="mb-6">
          <Notice tone={mode === "scripted" ? "warn" : "info"} title={mode === "scripted" ? "Scripted mode is on" : `Live provider: ${provider?.id} (${provider?.model})`}>
            {mode === "scripted"
              ? 'No provider key is configured, so the AI coworker replies with authored text and no language model is called. Calls below with provider "scripted" are those replies; they have no tokens and no cost.'
              : "Coworker replies, coaching notes, authoring drafts and QA advice are generated by this model. Scores are not."}
          </Notice>
        </div>

        <dl className="grid grid-cols-2 gap-y-5 md:grid-cols-4 xl:grid-cols-8">
          <Stat label="Model calls" value={s.totalCalls} basis={`Last ${days} ${days === 1 ? "day" : "days"}`} />
          <Stat label="Trace operations" value={s.totalSpans} basis="Model, workflow, tool, memory and evaluation spans" />
          <Stat
            label="Failed calls"
            value={s.errorRate.d ? `${s.errorRate.pct}%` : "No data"}
            basis={`${s.errorRate.n} of ${s.errorRate.d} model calls`}
            tone={s.errorRate.n ? "bad" : undefined}
          />
          <Stat label="Failed operations" value={s.failedSpans} basis="Any span that ended in an error" tone={s.failedSpans ? "bad" : undefined} />
          <Stat label="Average latency" value={s.latency.avgMs === null ? "No data" : `${s.latency.avgMs} ms`} basis="Model calls" />
          <Stat label="95th percentile" value={s.latency.p95Ms === null ? "No data" : `${s.latency.p95Ms} ms`} basis="Model calls" />
          <Stat label="Tokens" value={tokens.toLocaleString("en-US")} basis="Input plus output, as reported by the provider" />
          <Stat
            label="Cost"
            value={s.totalCalls === 0 ? "$0" : costUnknown ? "Unknown" : `$${cost.toFixed(4)}`}
            basis={costUnknown ? "A model in use has no configured price" : "Estimated from token counts and list prices"}
          />
        </dl>

        <div className="grid gap-x-8 lg:grid-cols-2">
          <Section title="Calls per day">
            <div className="panel p-4">
              <Chart type="bar" xLabel="Day" yLabel="Calls" series={[{ name: "Calls", points: s.daily.map((d) => ({ x: d.day.slice(5), y: d.calls })) }]} />
            </div>
          </Section>
          <Section title="Estimated cost per day" description="Zero for scripted replies. An estimate, never an invoice.">
            <div className="panel p-4">
              <Chart
                type="line"
                xLabel="Day"
                yLabel="Estimated cost"
                unit=" USD"
                series={[{ name: "Cost", points: s.daily.map((d) => ({ x: d.day.slice(5), y: Math.round(d.costUsd * 1e5) / 1e5 })) }]}
              />
            </div>
          </Section>
        </div>

        <Section title="By provider and model" description="Calls, tokens and estimated spend. A dash means the provider did not report that value.">
          {s.byModel.length ? (
            <div className="grid gap-x-8 gap-y-4 lg:grid-cols-3">
              <div className="panel overflow-x-auto lg:col-span-2">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th scope="col">Provider</th>
                      <th scope="col">Model</th>
                      <th scope="col" className="!text-right">
                        Calls
                      </th>
                      <th scope="col" className="!text-right">
                        Input tokens
                      </th>
                      <th scope="col" className="!text-right">
                        Output tokens
                      </th>
                      <th scope="col" className="!text-right">
                        Cost
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.byModel.map((m) => (
                      <tr key={m.provider + m.model}>
                        <td>{m.provider}</td>
                        <td className="num">{m.model}</td>
                        <td className="num text-right">{m.calls}</td>
                        <td className="num text-right">{m.inputTokens.toLocaleString("en-US")}</td>
                        <td className="num text-right">{m.outputTokens.toLocaleString("en-US")}</td>
                        <td className="num text-right">{m.costState === "unknown" ? "Unknown" : m.costState === "none" ? "None" : `$${(m.costUsd ?? 0).toFixed(4)} est.`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="panel divide-y divide-line self-start">
                <li className="px-4 py-2 text-[12.5px] font-semibold text-ink-2">By provider</li>
                {s.byProvider.map((p) => (
                  <li key={p.provider} className="flex justify-between gap-3 px-4 py-2">
                    <span>{p.provider}</span>
                    <span className="num text-right">
                      {p.calls.toLocaleString("en-US")} calls
                      <span className="block text-[12px] text-ink-3">
                        {p.costState === "unknown" ? "Cost unknown" : p.costState === "none" ? "No cost" : `$${(p.costUsd ?? 0).toFixed(4)} est.`}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <Empty title="No model calls in this range" />
          )}
        </Section>

        <div className="grid gap-x-8 lg:grid-cols-2">
          <Section title="Tool health" description="Tools the model requested, executed by an approved server-side handler.">
            {s.tools.length ? (
              <div className="panel overflow-x-auto">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th scope="col">Tool</th>
                      <th scope="col" className="!text-right">
                        Calls
                      </th>
                      <th scope="col" className="!text-right">
                        Failures
                      </th>
                      <th scope="col" className="!text-right">
                        Average
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.tools.map((t) => (
                      <tr key={t.tool}>
                        <td className="num">{t.tool}</td>
                        <td className="num text-right">{t.calls}</td>
                        <td className="num text-right">{t.failures}</td>
                        <td className="num text-right">{t.avgMs === null ? "" : `${t.avgMs} ms`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="No tool calls in this range" />
            )}
          </Section>
          <Section title="Workflow health" description="Typed prepare, respond and guard steps. A failed workflow is shown, never hidden.">
            {s.workflows.length ? (
              <div className="panel overflow-x-auto">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th scope="col">Workflow</th>
                      <th scope="col" className="!text-right">
                        Runs
                      </th>
                      <th scope="col" className="!text-right">
                        Failed
                      </th>
                      <th scope="col" className="!text-right">
                        Average
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.workflows.map((w) => (
                      <tr key={w.workflow}>
                        <td className="num">{w.workflow}</td>
                        <td className="num text-right">{w.runs}</td>
                        <td className="num text-right">{w.failed}</td>
                        <td className="num text-right">{w.avgMs === null ? "" : `${w.avgMs} ms`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty title="No workflow runs in this range" />
            )}
          </Section>
        </div>

        <Section title="Calls by agent" description="Model usage, failures and latency for each agent. Tokens and cost are as reported by the provider.">
          {s.byAgent.length ? (
            <div className="panel overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th scope="col">Agent</th>
                    <th scope="col" className="!text-right">
                      Calls
                    </th>
                    <th scope="col" className="!text-right">
                      Errors
                    </th>
                    <th scope="col" className="!text-right">
                      Input tokens
                    </th>
                    <th scope="col" className="!text-right">
                      Output tokens
                    </th>
                    <th scope="col" className="!text-right">
                      Average
                    </th>
                    <th scope="col" className="!text-right">
                      95th percentile
                    </th>
                    <th scope="col" className="!text-right">
                      Cost
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {s.byAgent.map((a) => (
                    <tr key={a.agent}>
                      <td className="capitalize">{a.agent}</td>
                      <td className="num text-right">{a.calls}</td>
                      <td className="num text-right">{a.errors || ""}</td>
                      <td className="num text-right">{a.inputTokens.toLocaleString("en-US")}</td>
                      <td className="num text-right">{a.outputTokens.toLocaleString("en-US")}</td>
                      <td className="num text-right">{a.avgMs === null ? "" : `${a.avgMs} ms`}</td>
                      <td className="num text-right">{a.p95Ms === null ? "" : `${a.p95Ms} ms`}</td>
                      <td className="num text-right">{a.costState === "unknown" ? "Unknown" : a.costState === "none" ? "None" : `$${(a.costUsd ?? 0).toFixed(4)} est.`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="No model calls in this range" />
          )}
        </Section>

        <div className="grid gap-x-8 lg:grid-cols-3">
          <Section title="Operations by kind">
            <ul className="panel divide-y divide-line">
              {s.byKind.map((k) => (
                <li key={k.kind} className="flex justify-between px-4 py-2 capitalize">
                  <span>{k.kind}</span>
                  <span className="num">{k.count}</span>
                </li>
              ))}
            </ul>
          </Section>
          <Section title="Memory activity" description="Session memory reads and writes. Attributes carry counts, never message text.">
            <ul className="panel divide-y divide-line">
              <li className="flex justify-between px-4 py-2">
                <span>Reads</span>
                <span className="num">{s.memory.reads}</span>
              </li>
              <li className="flex justify-between px-4 py-2">
                <span>Writes</span>
                <span className="num">{s.memory.writes}</span>
              </li>
              <li className="flex justify-between px-4 py-2">
                <span>All memory operations</span>
                <span className="num">{s.memory.total}</span>
              </li>
              <li className="flex justify-between px-4 py-2">
                <span>Failures</span>
                <span className={`num ${s.memory.errors ? "text-bad" : ""}`}>{s.memory.errors}</span>
              </li>
            </ul>
          </Section>
          <Section title="Health">
            <ul className="panel divide-y divide-line">
              <li className="flex justify-between px-4 py-2">
                <span>Failed operations</span>
                <span className={`num ${s.failedSpans ? "text-bad" : ""}`}>{s.failedSpans}</span>
              </li>
              <li className="flex justify-between px-4 py-2">
                <span>Evaluations run</span>
                <span className="num">{s.evaluations.total}</span>
              </li>
              <li className="flex justify-between px-4 py-2">
                <span>Evaluations failed</span>
                <span className={`num ${s.evaluations.failed ? "text-bad" : ""}`}>{s.evaluations.failed}</span>
              </li>
              {s.errors.map((e) => (
                <li key={e.category} className="flex justify-between px-4 py-2 text-bad">
                  <span>Error: {e.category}</span>
                  <span className="num">{e.count}</span>
                </li>
              ))}
            </ul>
          </Section>
        </div>

        <Section
          title="Evaluation outcomes"
          description="Recorded evaluation spans, grouped by suite. Promptfoo runs from the command line and writes here when its endpoint is configured."
        >
          {s.evaluations.bySuite.length ? (
            <div className="panel overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th scope="col">Suite</th>
                    <th scope="col" className="!text-right">
                      Cases
                    </th>
                    <th scope="col" className="!text-right">
                      Failed
                    </th>
                    <th scope="col" className="!text-right">
                      Pass rate
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {s.evaluations.bySuite.map((e) => (
                    <tr key={e.name}>
                      <td className="num">{e.name}</td>
                      <td className="num text-right">{e.total}</td>
                      <td className="num text-right">{e.failed}</td>
                      <td className="num text-right">{e.total ? `${Math.round(((e.total - e.failed) / e.total) * 1000) / 10}%` : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="No evaluation spans in this range">Run `pnpm eval:prompts` to evaluate the coworker and coaching agents.</Empty>
          )}
        </Section>

        <Section title="Recent operations" description="Newest first, up to 60. Open a trace to see every span in that session.">
          {s.recent.length ? (
            <div className="panel overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th scope="col">When (UTC)</th>
                    <th scope="col">Operation</th>
                    <th scope="col">Kind</th>
                    <th scope="col">Model</th>
                    <th scope="col">Prompt</th>
                    <th scope="col" className="!text-right">
                      Duration
                    </th>
                    <th scope="col" className="!text-right">
                      Tokens in / out
                    </th>
                    <th scope="col" className="!text-right">
                      Retries
                    </th>
                    <th scope="col">Result</th>
                    <th scope="col">Trace</th>
                  </tr>
                </thead>
                <tbody>
                  {s.recent.map((r) => (
                    <tr key={r.id}>
                      <td className="num whitespace-nowrap">{fmtDate(r.startedAt, true)}</td>
                      <td className="num">{r.name}</td>
                      <td className="capitalize">{r.kind}</td>
                      <td className="num">{r.model ?? ""}</td>
                      <td className="num">{r.promptVersion ?? ""}</td>
                      <td className="num text-right">{r.durationMs} ms</td>
                      <td className="num text-right">{r.inputTokens === null ? "" : `${r.inputTokens} / ${r.outputTokens ?? 0}`}</td>
                      <td className="num text-right">{r.retries || ""}</td>
                      <td>{r.status === "ok" ? <span className="tag tag-good">OK</span> : <span className="tag tag-bad">{r.errorCategory ?? "Error"}</span>}</td>
                      <td>
                        <Link className="num underline" href={`/ops/trace/${r.traceId}`}>
                          {r.traceId.slice(0, 8)}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty title="Nothing recorded in this range">Operations appear here as learners play simulations.</Empty>
          )}
        </Section>
      </div>
    </>
  );
}
