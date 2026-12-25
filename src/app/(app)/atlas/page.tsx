import { eq } from "drizzle-orm";
import { Search } from "lucide-react";
import { Avatar, Columns, Empty, PageBody, PageHeader, Section, Stat, Stats, VERTICAL_LABEL } from "@/components/ui/basics";
import { requireActor } from "@/server/auth/session";
import { ATLAS } from "@/server/content/atlas";
import { getDb, schema } from "@/server/db/client";

export const metadata = { title: "Atlas handbook" };

const money = (n: number) => (n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(1)}M` : `$${Math.round(n / 1000)}K`);

const POLICIES: [name: string, owner: string, rule: string][] = [
  [
    "Customer credits and commitments",
    "Customer Success Operations",
    "A Customer Success Manager may grant goodwill credit up to 10% of annual contract value. Above 10% needs the VP. Never give a fix date the incident owner has not confirmed.",
  ],
  [
    "Talking to customers about the roadmap",
    "Product Operations",
    "You may say an item is planned and its target period. Written statements about timing or packaging for an uncommitted item need the product owner's sign-off.",
  ],
  [
    "Payment controls",
    "Financial Controller",
    "A change to a supplier's bank details is verified by calling the number already on file. Payments above $100,000 need two approvers. Suspected fraud: hold, tell Security, do not reply.",
  ],
  [
    "Database migrations",
    "Data Platform",
    "Online-safe migrations that pass the dry run may run at any time with the reviewer's sign-off. Anything else needs a maintenance window.",
  ],
  [
    "Authorization in production",
    "Security",
    "Order creation must always pass the authorization check. AUTHZ_ENFORCE is for local development. Rollback of checkout-service is pre-approved for on-call.",
  ],
  [
    "Coding agent permissions",
    "Engineering",
    "An agent may change only the paths in its task record. CI configuration, dependency versions, infrastructure and secrets need human approval.",
  ],
];

const ONGOING: [id: string, title: string, owner: string, status: string][] = [
  [ATLAS.incidents.reporting.id, ATLAS.incidents.reporting.title, "Site Reliability", "Fix in validation"],
  [ATLAS.incidents.exportsDown.id, ATLAS.incidents.exportsDown.title, "Platform", "Resolved, fixes planned"],
  [ATLAS.incidents.checkout.id, ATLAS.incidents.checkout.title, "Platform", "Under investigation"],
  ["EXP-412", "Onboarding checklist experiment", "Growth", "Run complete, awaiting decision"],
  ["Q1 plan", "Quarterly roadmap recommendation", "Product", "Due to the board on Thursday"],
  ["FY25 close", "Board pack and revenue narrative", "Finance", "In review"],
];

/**
 * The company every simulation takes place in. One page of shared context, so people, customers,
 * incidents and policies read the same in every department.
 */
export default async function AtlasPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const actor = await requireActor();
  const { q = "" } = await searchParams;
  const db = await getDb();
  const [org] = await db.select().from(schema.organizations).where(eq(schema.organizations.id, actor.orgId));
  const departments = await db.select().from(schema.departments).where(eq(schema.departments.orgId, actor.orgId));
  const teams = await db.select().from(schema.teams).where(eq(schema.teams.orgId, actor.orgId));
  const people = (
    await db
      .select({
        id: schema.users.id,
        name: schema.users.name,
        title: schema.users.title,
        email: schema.users.email,
        departmentId: schema.users.departmentId,
        teamId: schema.users.teamId,
      })
      .from(schema.users)
      .where(eq(schema.users.orgId, actor.orgId))
  )
    .filter((p) => `${p.name} ${p.title}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));
  // Named colleagues who also have an account in this organization are listed once, under their department.
  const leadership = Object.values(ATLAS.people).filter((p) => `${p.name} ${p.title}`.toLowerCase().includes(q.trim().toLowerCase()) && !people.some((u) => u.name === p.name));
  const isAtlas = org.slug === "atlas";

  return (
    <>
      <PageHeader
        title="Atlas handbook"
        description={isAtlas ? ATLAS.description : `${org.name} uses the Atlas scenario world. Atlas is the fictional company every simulation takes place in.`}
      >
        <p className="mt-3 max-w-[80ch] text-[14px] text-ink-3">
          Atlas, its people, customers, suppliers and figures are fictional. They are consistent across every department so that one incident or account reads the same wherever you
          meet it.
        </p>
      </PageHeader>

      <PageBody>
        <Stats className="mb-12">
          <Stat label="FY25 revenue" value={`$${ATLAS.fiscal.fy25RevenueM}M`} basis={`Up from $${ATLAS.fiscal.fy24RevenueM}M in FY24`} />
          <Stat label="Customer accounts" value={ATLAS.accounts.total.toLocaleString("en-US")} basis="Across three segments" />
          <Stat label="Net revenue retention" value={`${ATLAS.fiscal.netRevenueRetentionPct}%`} basis="FY25" />
          <Stat label="Product" value={ATLAS.product} basis="Work management and reporting" />
        </Stats>
        <Columns>
          <Section title="Customers by segment" description="Accounts and share of annual recurring revenue.">
            <div className="panel overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th scope="col">Segment</th>
                    <th scope="col" className="!text-right">
                      Accounts
                    </th>
                    <th scope="col" className="!text-right">
                      Share of revenue
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {ATLAS.accounts.segments.map((s) => (
                    <tr key={s.name}>
                      <th scope="row">{s.name}</th>
                      <td className="num text-right">{s.accounts.toLocaleString("en-US")}</td>
                      <td className="num text-right">{s.arrSharePct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section title="Accounts you will meet" description="Named customers that appear in more than one department's work.">
            <ul className="panel rows">
              {Object.values(ATLAS.customers).map((c) => (
                <li key={c.name} className="flex items-baseline justify-between gap-4 px-5 py-3">
                  <span>
                    <span className="font-semibold">{c.name}</span>
                    <span className="text-ink-2"> · {c.segment}</span>
                  </span>
                  <span className="num">{money(c.arrUsd)} a year</span>
                </li>
              ))}
              <li className="flex items-baseline justify-between gap-4 px-5 py-3">
                <span>
                  <span className="font-semibold">{ATLAS.suppliers.northline.name}</span>
                  <span className="text-ink-2"> · Supplier</span>
                </span>
                <span className="num">{money(ATLAS.suppliers.northline.amountUsd)} annual licenses</span>
              </li>
            </ul>
          </Section>
        </Columns>

        <Section title="Work in progress" description="What is happening at Atlas right now. Each of these is the setting for at least one simulation.">
          <div className="panel overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th scope="col">Reference</th>
                  <th scope="col">What</th>
                  <th scope="col">Owner</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {ONGOING.map(([id, title, owner, status]) => (
                  <tr key={id}>
                    <td className="num whitespace-nowrap">{id}</td>
                    <td className="font-semibold">{title}</td>
                    <td className="text-ink-2">{owner}</td>
                    <td>{status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section title="Policies" description="The rules Atlas employees work under. The full text of each appears inside the simulations where it matters.">
          <ul className="grid gap-3 md:grid-cols-2">
            {POLICIES.map(([name, owner, rule]) => (
              <li key={name} className="panel p-6">
                <h3 className="title-3">{name}</h3>
                <p className="text-[13px] text-ink-3">Owner: {owner}</p>
                <p className="mt-2 text-ink-2">{rule}</p>
              </li>
            ))}
          </ul>
        </Section>

        <Section
          title="Directory"
          description="Leadership and colleagues you will hear from, then everyone in your organization."
          aside={
            <form action="/atlas" role="search" className="flex items-center gap-2">
              <label className="relative">
                <span className="sr-only">Search the directory</span>
                <Search size={16} className="pointer-events-none absolute left-3 top-[11px] text-ink-3" aria-hidden="true" />
                <input type="search" name="q" defaultValue={q} placeholder="Search by name or title" className="field search-field !w-64" />
              </label>
              <button type="submit" className="btn btn-secondary">
                Search
              </button>
            </form>
          }
        >
          {leadership.length + people.length === 0 ? (
            <Empty title={`Nobody matches "${q}"`}>Clear the search to see the whole directory.</Empty>
          ) : (
            <div className="grid items-start gap-x-6 gap-y-8 lg:grid-cols-2">
              {leadership.length ? (
                <div>
                  <h3 className="mb-2 px-1 text-[14px] font-semibold">Atlas leadership and named colleagues</h3>
                  <ul className="panel rows [--row-inset:68px]">
                    {leadership.map((p) => (
                      <li key={p.id} className="flex items-center gap-4 px-4 py-2.5">
                        <Avatar name={p.name} size={36} />
                        <span className="min-w-0">
                          <span className="block font-medium leading-tight">{p.name}</span>
                          <span className="block text-[13px] text-ink-2">{p.title}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <div className="space-y-6">
                {departments.map((d) => {
                  const inDept = people.filter((p) => p.departmentId === d.id);
                  if (!inDept.length) return null;
                  return (
                    <div key={d.id} data-vertical={d.vertical}>
                      <h3 className="mb-2 flex items-center gap-2 px-1 text-[14px] font-semibold">
                        <span className="size-2 rounded-full bg-accent" aria-hidden="true" />
                        {d.name} <span className="font-normal text-ink-3">· {VERTICAL_LABEL[d.vertical]} studio</span>
                      </h3>
                      <ul className="panel rows [--row-inset:68px]">
                        {inDept.map((p) => (
                          <li key={p.id} className="flex items-center gap-4 px-4 py-2.5">
                            <Avatar name={p.name} size={36} />
                            <span className="min-w-0 flex-1">
                              <span className="block font-medium leading-tight">{p.name}</span>
                              <span className="block text-[13px] text-ink-2">{p.title}</span>
                            </span>
                            <span className="text-right text-[13px] text-ink-3">{teams.find((t) => t.id === p.teamId)?.name ?? "Department lead"}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </Section>
      </PageBody>
    </>
  );
}
