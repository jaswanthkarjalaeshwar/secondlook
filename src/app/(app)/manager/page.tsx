import { notFound } from "next/navigation";
import { AnalyticsView, RangeFilter } from "@/components/analytics-view";
import { AssignPanel } from "@/components/assign-panel";
import { AssignmentsTable } from "@/components/assignments-table";
import { PageHeader, Section } from "@/components/ui/basics";
import { assignmentTargets, listAssignments } from "@/server/admin/service";
import { overview } from "@/server/analytics/metrics";
import { can } from "@/server/auth/permissions";
import { requireActor } from "@/server/auth/session";

export const metadata = { title: "Department" };

export default async function ManagerPage({ searchParams }: { searchParams: Promise<{ days?: string; dept?: string }> }) {
  const actor = await requireActor();
  if (!can(actor, "team.view")) notFound();
  const sp = await searchParams;
  const days = [14, 30, 60, 90].includes(Number(sp.days)) ? Number(sp.days) : 60;
  const targets = await assignmentTargets(actor);
  const departmentId = targets.departments.some((d) => d.id === sp.dept) ? sp.dept : undefined;
  const [o, assignments] = await Promise.all([overview(actor, { days, departmentId }), listAssignments(actor)]);
  const orgWide = can(actor, "analytics.view_org");
  const name = departmentId ? targets.departments.find((d) => d.id === departmentId)!.name : orgWide ? "All departments" : targets.departments.map((d) => d.name).join(", ");

  return (
    <>
      <PageHeader
        title={orgWide ? "Departments" : name}
        description="Assign simulations and follow how the group is doing. You see who has completed assigned work and group-level results. Individual scores and answers stay with the learner."
      >
        <RangeFilter days={days} action="/manager" departments={targets.departments.length > 1 ? targets.departments : undefined} departmentId={departmentId} />
      </PageHeader>
      <div className="px-6 py-7 lg:px-8">
        <Section title="Assign a simulation" description="A scenario goes only to people whose department matches its workspace.">
          <AssignPanel
            targets={{
              departments: targets.departments,
              teams: targets.teams,
              users: targets.users,
              scenarios: targets.scenarios.map((s) => ({ id: s.id, title: s.title, vertical: s.vertical })),
              titles: targets.titles,
            }}
          />
        </Section>
        <Section title="Assignments" description="Open a row to see who has started and finished.">
          <AssignmentsTable rows={assignments.filter((a) => !departmentId || targets.departments.find((d) => d.id === departmentId)?.vertical === a.vertical)} />
        </Section>
        <div className="mt-9">
          <AnalyticsView o={o} scope={name} showDepartments={targets.departments.length > 1 && !departmentId} />
        </div>
      </div>
    </>
  );
}
