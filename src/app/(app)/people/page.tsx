import { desc, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { PeopleTable, RetentionForm } from "@/components/people-table";
import { fmtDate, Notice, PageHeader, Section } from "@/components/ui/basics";
import { people } from "@/server/admin/service";
import { can, PERMISSIONS, type Permission } from "@/server/auth/permissions";
import { requireActor } from "@/server/auth/session";
import { getDb, schema } from "@/server/db/client";

export const metadata = { title: "People and roles" };

export default async function PeoplePage() {
  const actor = await requireActor();
  if (!can(actor, "users.manage")) notFound();
  const data = await people(actor);
  const db = await getDb();
  const [org] = await db.select().from(schema.organizations).where(eq(schema.organizations.id, actor.orgId));
  const audit = await db
    .select({ a: schema.auditEvents, actor: schema.users.name })
    .from(schema.auditEvents)
    .leftJoin(schema.users, eq(schema.users.id, schema.auditEvents.actorId))
    .where(eq(schema.auditEvents.orgId, actor.orgId))
    .orderBy(desc(schema.auditEvents.at))
    .limit(25);
  const nameOf = (id: string) => data.users.find((u) => u.id === id)?.name ?? id;

  return (
    <>
      <PageHeader
        title="People and roles"
        description={`${org.name}: ${data.users.length} people in ${data.departments.length} departments. Access is decided on the server from the roles granted here.`}
      />
      <div className="px-6 py-7 lg:px-8">
        {org.settings.synthetic ? (
          <div className="mb-6">
            <Notice tone="warn" title="Synthetic accounts">
              Everyone in this organization was created by the seed script for demonstration. No account here belongs to a real person.
            </Notice>
          </div>
        ) : null}
        <Section title="People" description="Changes take effect on the person's next page load.">
          <PeopleTable
            users={data.users}
            roles={data.roles.map((r) => ({ key: r.key, name: r.name, description: r.description, permissions: r.permissions }))}
            departments={data.departments.map((d) => ({ id: d.id, name: d.name }))}
            selfId={actor.userId}
            canGrantPlatform={actor.roles.some((r) => r.key === "platform_admin")}
          />
        </Section>

        <Section title="What each role can do" description="Roles are sets of permissions stored in the database. Features check permissions, never role names.">
          <div className="panel overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th scope="col">Permission</th>
                  {data.roles.map((r) => (
                    <th key={r.key} scope="col" className="!text-center !whitespace-normal">
                      {r.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(Object.keys(PERMISSIONS) as Permission[]).map((p) => (
                  <tr key={p}>
                    <th scope="row" className="!bg-transparent !text-[13px] !font-normal !text-ink">
                      {PERMISSIONS[p]}
                    </th>
                    {data.roles.map((r) => (
                      <td key={r.key} className="text-center">
                        {r.permissions.includes(p) ? <span className="font-semibold text-good">Yes</span> : <span className="text-ink-3">No</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        {can(actor, "privacy.manage") ? (
          <Section title="Privacy and retention" description="These settings apply to the whole organization.">
            <RetentionForm
              initial={{
                minCohortSize: org.settings.minCohortSize,
                traceRetentionDays: org.settings.traceRetentionDays,
                learnerMemoryRetentionDays: org.settings.learnerMemoryRetentionDays,
                conversationRetentionDays: org.settings.conversationRetentionDays ?? 90,
              }}
            />
          </Section>
        ) : null}

        <Section title="Audit log" description="The 25 most recent sensitive actions in this organization.">
          {audit.length ? (
            <div className="panel overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th scope="col">When (UTC)</th>
                    <th scope="col">Who</th>
                    <th scope="col">Action</th>
                    <th scope="col">Target</th>
                  </tr>
                </thead>
                <tbody>
                  {audit.map((r) => (
                    <tr key={r.a.id}>
                      <td className="num whitespace-nowrap">{fmtDate(r.a.at, true)}</td>
                      <td>{r.actor ?? "System"}</td>
                      <td className="num">{r.a.action}</td>
                      <td className="text-ink-2">{r.a.target.startsWith("usr_") ? nameOf(r.a.target) : r.a.target}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-ink-2">No sensitive actions have been recorded yet. Role changes, assignments and publishing appear here.</p>
          )}
        </Section>
      </div>
    </>
  );
}
