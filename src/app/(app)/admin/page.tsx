import Link from "next/link";
import { notFound } from "next/navigation";
import { AnalyticsView, RangeFilter } from "@/components/analytics-view";
import { Columns, PageBody, PageHeader, Section, Stat, Stats } from "@/components/ui/basics";
import { assignmentTargets } from "@/server/admin/service";
import { opsSummary, overview } from "@/server/analytics/metrics";
import { can } from "@/server/auth/permissions";
import { requireActor } from "@/server/auth/session";
import { studioList } from "@/server/content/service";

export const metadata = { title: "Organization" };

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ days?: string; dept?: string }> }) {
  const actor = await requireActor();
  if (!can(actor, "analytics.view_org")) notFound();
  const sp = await searchParams;
  const days = [14, 30, 60, 90].includes(Number(sp.days)) ? Number(sp.days) : 60;
  const targets = await assignmentTargets(actor);
  const departmentId = targets.departments.some((d) => d.id === sp.dept) ? sp.dept : undefined;
  const [o, ops, content] = await Promise.all([overview(actor, { days, departmentId }), opsSummary(actor, { days }), studioList(actor)]);
  const published = content.filter((s) => s.publishedVersionId && !s.retiredAt).length;
  const inReview = content.filter((s) => s.working?.status === "in_review").length;
  const drafts = content.filter((s) => s.working && s.working.status !== "in_review").length;
  const retired = content.filter((s) => s.retiredAt).length;
  const cost = ops.byModel.some((m) => m.costState === "unknown") ? null : ops.byModel.reduce((n, m) => n + (m.costUsd ?? 0), 0);

  return (
    <>
      <PageHeader
        title="Organization"
        description="The training programme across every department. Each figure states what it counts, out of what, and over which period."
        actions={
          <>
            <Link href="/manager" className="btn btn-secondary">
              Assign simulations
            </Link>
            <Link href="/people" className="btn btn-secondary">
              People and roles
            </Link>
          </>
        }
      >
        <RangeFilter days={days} action="/admin" departments={targets.departments} departmentId={departmentId} />
      </PageHeader>
      <PageBody>
        <AnalyticsView o={o} scope={departmentId ? targets.departments.find((d) => d.id === departmentId)!.name : "Whole organization"} showDepartments={!departmentId} />

        <Columns>
          <Section
            title="Scenario content"
            description="Current publication status of every scenario in the organization."
            aside={
              <Link href="/studio" className="btn btn-link">
                Open the Scenario Studio
              </Link>
            }
          >
            <Stats className="md:!grid-cols-2">
              <Stat label="Published" value={published} />
              <Stat label="In review" value={inReview} />
              <Stat label="Drafts" value={drafts} />
              <Stat label="Retired" value={retired} />
            </Stats>
          </Section>
          <Section
            title="AI cost and reliability"
            description={`Language model calls in the last ${days} days.`}
            aside={
              <Link href="/ops" className="btn btn-link">
                Open AI operations
              </Link>
            }
          >
            <Stats className="md:!grid-cols-2">
              <Stat label="Calls" value={ops.totalCalls} />
              <Stat label="Failed" value={ops.errorRate.d ? `${ops.errorRate.pct}%` : "No data"} basis={`${ops.errorRate.n} of ${ops.errorRate.d}`} />
              <Stat label="95th percentile" value={ops.latency.p95Ms === null ? "No data" : `${ops.latency.p95Ms} ms`} />
              <Stat
                label="Estimated cost"
                value={ops.totalCalls === 0 ? "$0" : cost === null ? "Unknown" : `$${cost.toFixed(4)}`}
                basis={cost === null ? "Pricing not configured for a model in use" : "Estimate from provider token counts"}
              />
            </Stats>
          </Section>
        </Columns>
      </PageBody>
    </>
  );
}
