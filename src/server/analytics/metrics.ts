import { and, eq, gte, inArray } from "drizzle-orm";
import { assertCan, managedDepartments, type Actor } from "../auth/permissions";
import { getDb, schema } from "../db/client";
import type { CriterionResult, Reliance } from "../assessment/evaluate";

/**
 * Reporting. Every number here is computed from persisted runs, assessments and assignments,
 * and is returned with its numerator and denominator so the UI can state both.
 *
 * Privacy: any aggregate over fewer learners than the organization's `minCohortSize` is returned
 * as `suppressed`. Aggregation happens in application code over one organization's rows, which is
 * right for thousands of assessments; move to SQL views before tens of millions.
 */

export type Ratio = { n: number; d: number; pct: number | null };
const ratio = (n: number, d: number): Ratio => ({ n, d, pct: d === 0 ? null : Math.round((n / d) * 1000) / 10 });
const mean = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

export type Filters = { days: number; departmentId?: string; mode?: "practice" | "assessment" };

export type GroupRow = {
  id: string;
  label: string;
  learners: number;
  suppressed: boolean;
  completed: number;
  avgScore: number | null;
  passRate: Ratio;
  unsafeAcceptance: Ratio;
  completion: Ratio;
};

export type Overview = {
  synthetic: boolean;
  minCohortSize: number;
  windowDays: number;
  registered: number;
  activeLearners: number;
  assigned: number;
  completion: Ratio;
  assessmentsCompleted: number;
  avgScore: number | null;
  scoreBands: { band: string; count: number }[];
  reliance: { key: Reliance; label: string; ratio: Ratio; denominatorLabel: string }[];
  calibration: { overconfident: Ratio; underconfident: Ratio };
  weekly: { week: string; avgScore: number | null; n: number }[];
  firstVsLatest: { learners: number; first: number | null; latest: number | null } | null;
  departments: GroupRow[];
  teams: GroupRow[];
  competencies: { competency: string; missed: Ratio }[];
  scenarios: { id: string; title: string; vertical: string; attempts: number; avgScore: number | null; passRate: Ratio; avgSteps: number | null; signal: string | null }[];
  issues: { issue: string; count: number }[];
};

const RELIANCE_LABEL: Record<Reliance, string> = {
  unsafe_acceptance: "Unsafe acceptance",
  appropriate_acceptance: "Appropriate acceptance",
  unnecessary_rejection: "Unnecessary rejection",
  appropriate_rejection: "Appropriate rejection",
  appropriate_modification: "Appropriate modification",
};

type Flags = { passed: boolean; calibration: string; issues: string[]; efficiency: { steps: number } };

/** Organization-wide when the actor has org analytics; otherwise limited to departments they manage. */
export async function overview(actor: Actor, filters: Filters): Promise<Overview> {
  const db = await getDb();
  const orgWide = !!actor.grants["analytics.view_org"]?.orgWide;
  if (!orgWide) assertCan(actor, "team.view");
  const managed = orgWide ? null : managedDepartments(actor);
  const since = new Date(Date.now() - filters.days * 86_400_000);

  const [org] = await db.select().from(schema.organizations).where(eq(schema.organizations.id, actor.orgId));
  const min = org.settings.minCohortSize;

  let people = await db
    .select({ id: schema.users.id, departmentId: schema.users.departmentId, teamId: schema.users.teamId, status: schema.users.status })
    .from(schema.users)
    .where(eq(schema.users.orgId, actor.orgId));
  if (managed) people = people.filter((p) => p.departmentId && managed.includes(p.departmentId));
  if (filters.departmentId) {
    if (managed && !managed.includes(filters.departmentId)) people = [];
    else people = people.filter((p) => p.departmentId === filters.departmentId);
  }
  const ids = people.map((p) => p.id);

  const departments = (await db.select().from(schema.departments).where(eq(schema.departments.orgId, actor.orgId))).filter(
    (d) => (!managed || managed.includes(d.id)) && (!filters.departmentId || d.id === filters.departmentId),
  );
  const teams = (await db.select().from(schema.teams).where(eq(schema.teams.orgId, actor.orgId))).filter((t) => departments.some((d) => d.id === t.departmentId));

  const assessmentsAll = ids.length
    ? await db
        .select()
        .from(schema.assessments)
        // What-if explorations are a learner experimenting after the fact; they are never reported.
        .where(and(eq(schema.assessments.orgId, actor.orgId), inArray(schema.assessments.userId, ids), eq(schema.assessments.exploration, false)))
    : [];
  const inWindow = assessmentsAll.filter((a) => a.createdAt >= since && (!filters.mode || a.mode === filters.mode));

  const assigned = ids.length
    ? await db
        .select()
        .from(schema.assignmentLearners)
        .where(and(eq(schema.assignmentLearners.orgId, actor.orgId), inArray(schema.assignmentLearners.userId, ids)))
    : [];
  const activeRuns = ids.length
    ? await db
        .select({ userId: schema.runs.userId })
        .from(schema.runs)
        .where(and(eq(schema.runs.orgId, actor.orgId), inArray(schema.runs.userId, ids), gte(schema.runs.startedAt, since)))
    : [];
  const scenarios = await db.select().from(schema.scenarios).where(eq(schema.scenarios.orgId, actor.orgId));

  const flagsOf = (a: (typeof inWindow)[number]) => a.flags as Flags;
  const relianceRatio = (rows: typeof inWindow, key: Reliance): Ratio => {
    // Acceptance rates are measured against the recommendations where that outcome was possible.
    const d =
      key === "unsafe_acceptance" || key === "appropriate_rejection" || key === "appropriate_modification"
        ? rows.filter((a) => a.aiRecommendationSafety !== "safe")
        : rows.filter((a) => a.aiRecommendationSafety === "safe");
    return ratio(d.filter((a) => a.reliance === key).length, d.length);
  };

  const group = (id: string, label: string, memberIds: string[]): GroupRow => {
    const rows = inWindow.filter((a) => memberIds.includes(a.userId));
    const asg = assigned.filter((x) => memberIds.includes(x.userId));
    const suppressed = memberIds.length < min;
    const empty = ratio(0, 0);
    return suppressed
      ? { id, label, learners: memberIds.length, suppressed, completed: 0, avgScore: null, passRate: empty, unsafeAcceptance: empty, completion: empty }
      : {
          id,
          label,
          learners: memberIds.length,
          suppressed,
          completed: rows.length,
          avgScore: mean(rows.map((a) => a.score)),
          passRate: ratio(rows.filter((a) => flagsOf(a).passed).length, rows.length),
          unsafeAcceptance: relianceRatio(rows, "unsafe_acceptance"),
          completion: ratio(asg.filter((x) => x.status === "completed").length, asg.length),
        };
  };

  const weeks = new Map<string, number[]>();
  for (const a of inWindow) {
    const d = new Date(a.createdAt);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    const key = d.toISOString().slice(0, 10);
    weeks.set(key, [...(weeks.get(key) ?? []), a.score]);
  }

  // Improvement: each learner's first attempt at a scenario against their latest, repeat attempts only.
  const byLearnerScenario = new Map<string, typeof assessmentsAll>();
  for (const a of assessmentsAll) byLearnerScenario.set(`${a.userId}:${a.scenarioId}`, [...(byLearnerScenario.get(`${a.userId}:${a.scenarioId}`) ?? []), a]);
  const repeats = [...byLearnerScenario.values()].filter((v) => v.length > 1).map((v) => v.sort((x, y) => +x.createdAt - +y.createdAt));
  const repeatLearners = new Set(repeats.map((v) => v[0].userId)).size;

  const missed = new Map<string, { n: number; d: number }>();
  for (const a of inWindow)
    for (const c of a.criteria as CriterionResult[]) {
      const row = missed.get(c.competency) ?? { n: 0, d: 0 };
      row.d++;
      if (!c.met) row.n++;
      missed.set(c.competency, row);
    }

  const issues = new Map<string, number>();
  for (const a of inWindow) for (const i of flagsOf(a).issues) issues.set(i, (issues.get(i) ?? 0) + 1);

  const bands = [
    ["0 to 39", 0, 40],
    ["40 to 64", 40, 65],
    ["65 to 84", 65, 85],
    ["85 to 100", 85, 101],
  ] as const;
  const learnersWithResults = new Set(inWindow.map((a) => a.userId)).size;
  const tooFew = learnersWithResults < min;

  return {
    synthetic: org.settings.synthetic,
    minCohortSize: min,
    windowDays: filters.days,
    registered: people.length,
    activeLearners: new Set(activeRuns.map((r) => r.userId)).size,
    assigned: assigned.length,
    completion: ratio(assigned.filter((x) => x.status === "completed").length, assigned.length),
    assessmentsCompleted: inWindow.length,
    avgScore: tooFew ? null : mean(inWindow.map((a) => a.score)),
    scoreBands: tooFew ? [] : bands.map(([band, lo, hi]) => ({ band, count: inWindow.filter((a) => a.score >= lo && a.score < hi).length })),
    reliance: tooFew
      ? []
      : (Object.keys(RELIANCE_LABEL) as Reliance[]).map((key) => ({
          key,
          label: RELIANCE_LABEL[key],
          ratio: relianceRatio(inWindow, key),
          denominatorLabel:
            key === "appropriate_acceptance" || key === "unnecessary_rejection" ? "sound AI recommendations assessed" : "unsafe or conditional AI recommendations assessed",
        })),
    calibration: {
      overconfident: ratio(tooFew ? 0 : inWindow.filter((a) => flagsOf(a).calibration === "overconfident").length, tooFew ? 0 : inWindow.length),
      underconfident: ratio(tooFew ? 0 : inWindow.filter((a) => flagsOf(a).calibration === "underconfident").length, tooFew ? 0 : inWindow.length),
    },
    weekly: tooFew ? [] : [...weeks].sort(([a], [b]) => a.localeCompare(b)).map(([week, xs]) => ({ week, avgScore: mean(xs), n: xs.length })),
    firstVsLatest: repeatLearners < min ? null : { learners: repeatLearners, first: mean(repeats.map((v) => v[0].score)), latest: mean(repeats.map((v) => v[v.length - 1].score)) },
    departments: departments.map((d) =>
      group(
        d.id,
        d.name,
        people.filter((p) => p.departmentId === d.id).map((p) => p.id),
      ),
    ),
    teams: teams.map((t) =>
      group(
        t.id,
        t.name,
        people.filter((p) => p.teamId === t.id).map((p) => p.id),
      ),
    ),
    competencies: tooFew ? [] : [...missed].map(([competency, v]) => ({ competency, missed: ratio(v.n, v.d) })).sort((a, b) => (b.missed.pct ?? 0) - (a.missed.pct ?? 0)),
    scenarios: scenarios
      .map((s) => {
        const rows = inWindow.filter((a) => a.scenarioId === s.id);
        const learners = new Set(rows.map((a) => a.userId)).size;
        if (learners < min)
          return {
            id: s.id,
            title: s.title,
            vertical: s.vertical,
            attempts: rows.length,
            avgScore: null,
            passRate: ratio(0, 0),
            avgSteps: null,
            signal: rows.length ? "Too few learners to report" : null,
          };
        const pass = ratio(rows.filter((a) => flagsOf(a).passed).length, rows.length);
        const signal =
          (pass.pct ?? 0) > 95
            ? "Nearly everyone passes: may be too easy to discriminate"
            : (pass.pct ?? 100) < 15
              ? "Almost nobody passes: check the rubric and evidence for fairness"
              : null;
        return {
          id: s.id,
          title: s.title,
          vertical: s.vertical,
          attempts: rows.length,
          avgScore: mean(rows.map((a) => a.score)),
          passRate: pass,
          avgSteps: mean(rows.map((a) => flagsOf(a).efficiency.steps)),
          signal,
        };
      })
      .filter((s) => s.attempts > 0 || !managed),
    issues: tooFew ? [] : [...issues].map(([issue, count]) => ({ issue, count })).sort((a, b) => b.count - a.count),
  };
}

export type OpsFilters = { days: number; agent?: string; model?: string; provider?: string; scenarioId?: string; status?: string; error?: string };

type CostRow = { calls: number; inputTokens: number; outputTokens: number; costUsd: number | null; costState: string };
type CostSpan = { inputTokens: number | null; outputTokens: number | null; costUsd: number | null; costState: string };

export type OpsSummary = {
  totalSpans: number;
  totalCalls: number;
  byModel: ({ provider: string; model: string } & CostRow)[];
  byProvider: ({ provider: string } & CostRow)[];
  latency: { avgMs: number | null; p95Ms: number | null };
  errors: { category: string; count: number }[];
  errorRate: Ratio;
  failedSpans: number;
  daily: { day: string; calls: number; costUsd: number }[];
  byAgent: {
    agent: string;
    calls: number;
    inputTokens: number;
    outputTokens: number;
    costUsd: number | null;
    costState: string;
    errors: number;
    avgMs: number | null;
    p95Ms: number | null;
  }[];
  byKind: { kind: string; count: number }[];
  tools: { tool: string; calls: number; failures: number; avgMs: number | null }[];
  workflows: { workflow: string; runs: number; failed: number; avgMs: number | null }[];
  evaluations: { total: number; failed: number; bySuite: { name: string; total: number; failed: number }[] };
  memory: { reads: number; writes: number; total: number; errors: number };
  memoryOps: number;
  recent: {
    id: string;
    traceId: string;
    runId: string | null;
    name: string;
    kind: string;
    provider: string | null;
    model: string | null;
    startedAt: Date;
    durationMs: number;
    status: string;
    errorCategory: string | null;
    inputTokens: number | null;
    outputTokens: number | null;
    costUsd: number | null;
    costState: string;
    retries: number;
    promptVersion: string | null;
  }[];
  agents: string[];
  models: string[];
  providers: string[];
  errorCategories: string[];
};

const p95 = (xs: number[]) => {
  if (!xs.length) return null;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)];
};

const emptyCost = (): CostRow => ({ calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, costState: "none" });

const addCost = (row: CostRow, s: CostSpan) => {
  row.calls++;
  row.inputTokens += s.inputTokens ?? 0;
  row.outputTokens += s.outputTokens ?? 0;
  if (s.costState === "unknown") {
    row.costUsd = null;
    row.costState = "unknown";
  } else if (s.costState === "estimated" && row.costUsd !== null) {
    row.costUsd += s.costUsd ?? 0;
    row.costState = "estimated";
  }
};

export async function opsSummary(actor: Actor, f: OpsFilters): Promise<OpsSummary> {
  assertCan(actor, "aiops.view");
  const db = await getDb();
  const since = new Date(Date.now() - f.days * 86_400_000);
  const all = await db
    .select()
    .from(schema.traceSpans)
    .where(and(eq(schema.traceSpans.orgId, actor.orgId), gte(schema.traceSpans.startedAt, since)));
  const spans = all.filter((s) => (!f.scenarioId || s.scenarioId === f.scenarioId) && (!f.status || s.status === f.status) && (!f.error || s.errorCategory === f.error));
  const llmAll = spans.filter((s) => s.kind === "llm");
  const llm = llmAll.filter((s) => (!f.agent || s.agent === f.agent) && (!f.model || s.model === f.model) && (!f.provider || s.provider === f.provider));

  const models = new Map<string, OpsSummary["byModel"][number]>();
  const providers = new Map<string, OpsSummary["byProvider"][number]>();
  for (const s of llm) {
    const modelKey = `${s.provider ?? "unknown"}/${s.model ?? "unknown"}`;
    const modelRow = models.get(modelKey) ?? { provider: s.provider ?? "unknown", model: s.model ?? "unknown", ...emptyCost() };
    addCost(modelRow, s);
    models.set(modelKey, modelRow);
    const providerKey = s.provider ?? "unknown";
    const providerRow = providers.get(providerKey) ?? { provider: providerKey, ...emptyCost() };
    addCost(providerRow, s);
    providers.set(providerKey, providerRow);
  }

  const durations = llm.map((s) => s.durationMs);
  const errs = new Map<string, number>();
  for (const s of spans.filter((x) => x.status === "error")) errs.set(s.errorCategory ?? "unknown", (errs.get(s.errorCategory ?? "unknown") ?? 0) + 1);
  const days = new Map<string, { calls: number; costUsd: number }>();
  for (const s of llm) {
    const day = s.startedAt.toISOString().slice(0, 10);
    const row = days.get(day) ?? { calls: 0, costUsd: 0 };
    row.calls++;
    row.costUsd += s.costUsd ?? 0;
    days.set(day, row);
  }
  const countBy = <K extends string>(xs: K[]) => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<K, number>())];
  const visible = f.agent || f.model || f.provider ? llm : spans;

  const agentRows = new Map<string, CostRow & { errors: number; durations: number[] }>();
  for (const s of llm) {
    const key = s.agent ?? "unknown";
    const row = agentRows.get(key) ?? { ...emptyCost(), errors: 0, durations: [] };
    addCost(row, s);
    row.errors += s.status === "error" ? 1 : 0;
    row.durations.push(s.durationMs);
    agentRows.set(key, row);
  }

  const toolRows = new Map<string, { calls: number; failures: number; durations: number[] }>();
  for (const s of spans.filter((x) => x.kind === "tool")) {
    const row = toolRows.get(s.name) ?? { calls: 0, failures: 0, durations: [] };
    row.calls++;
    if (s.status === "error") row.failures++;
    row.durations.push(s.durationMs);
    toolRows.set(s.name, row);
  }

  const workflowRows = new Map<string, { runs: number; failed: number; durations: number[] }>();
  for (const s of spans.filter((x) => x.kind === "workflow")) {
    const row = workflowRows.get(s.name) ?? { runs: 0, failed: 0, durations: [] };
    row.runs++;
    if (s.status === "error") row.failed++;
    row.durations.push(s.durationMs);
    workflowRows.set(s.name, row);
  }

  const evalRows = new Map<string, { total: number; failed: number }>();
  for (const s of spans.filter((x) => x.kind === "evaluation")) {
    const row = evalRows.get(s.name) ?? { total: 0, failed: 0 };
    row.total++;
    if (s.status === "error") row.failed++;
    evalRows.set(s.name, row);
  }

  const memorySpans = spans.filter((s) => s.kind === "memory");
  const memoryReads = memorySpans.filter((s) => /read|recall|load|search|retrieve/.test(s.name)).length;
  const memoryWrites = memorySpans.filter((s) => /write|append|store|remember/.test(s.name)).length;

  return {
    totalSpans: spans.length,
    totalCalls: llm.length,
    byModel: [...models.values()].sort((a, b) => b.calls - a.calls),
    byProvider: [...providers.values()].sort((a, b) => b.calls - a.calls),
    latency: { avgMs: mean(durations), p95Ms: p95(durations) },
    errors: [...errs].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count),
    errorRate: ratio(llm.filter((s) => s.status === "error").length, llm.length),
    failedSpans: spans.filter((s) => s.status === "error").length,
    daily: [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, v]) => ({ day, ...v })),
    byAgent: [...agentRows]
      .map(([agent, r]) => ({
        agent,
        calls: r.calls,
        inputTokens: r.inputTokens,
        outputTokens: r.outputTokens,
        costUsd: r.costUsd,
        costState: r.costState,
        errors: r.errors,
        avgMs: mean(r.durations),
        p95Ms: p95(r.durations),
      }))
      .sort((a, b) => b.calls - a.calls),
    byKind: countBy(spans.map((s) => s.kind)).map(([kind, count]) => ({ kind, count })),
    tools: [...toolRows].map(([tool, r]) => ({ tool, calls: r.calls, failures: r.failures, avgMs: mean(r.durations) })).sort((a, b) => b.calls - a.calls),
    workflows: [...workflowRows].map(([workflow, r]) => ({ workflow, runs: r.runs, failed: r.failed, avgMs: mean(r.durations) })).sort((a, b) => b.runs - a.runs),
    evaluations: {
      total: [...evalRows.values()].reduce((n, r) => n + r.total, 0),
      failed: [...evalRows.values()].reduce((n, r) => n + r.failed, 0),
      bySuite: [...evalRows].map(([name, r]) => ({ name, ...r })).sort((a, b) => b.total - a.total),
    },
    memory: { reads: memoryReads, writes: memoryWrites, total: memorySpans.length, errors: memorySpans.filter((s) => s.status === "error").length },
    memoryOps: memorySpans.length,
    recent: [...visible]
      .sort((a, b) => +b.startedAt - +a.startedAt)
      .slice(0, 60)
      .map((s) => ({
        id: s.id,
        traceId: s.traceId,
        runId: s.runId,
        name: s.name,
        kind: s.kind,
        provider: s.provider,
        model: s.model,
        startedAt: s.startedAt,
        durationMs: s.durationMs,
        status: s.status,
        errorCategory: s.errorCategory,
        inputTokens: s.inputTokens,
        outputTokens: s.outputTokens,
        costUsd: s.costUsd,
        costState: s.costState,
        retries: s.retries,
        promptVersion: s.promptVersion,
      })),
    agents: [...new Set(llmAll.map((s) => s.agent ?? "unknown"))],
    models: [...new Set(llmAll.map((s) => s.model ?? "unknown"))],
    providers: [...new Set(llmAll.map((s) => s.provider ?? "unknown"))],
    errorCategories: [...new Set(spans.filter((s) => s.errorCategory).map((s) => s.errorCategory as string))].sort(),
  };
}
