import { notFound } from "next/navigation";
import { ScenarioRow } from "@/components/scenario-row";
import { Empty, PageHeader, Section } from "@/components/ui/basics";
import { canAccessVertical } from "@/server/auth/permissions";
import { requireActor } from "@/server/auth/session";
import { ATLAS } from "@/server/content/atlas";
import { learnerContext } from "@/server/learner/home";
import { VERTICAL_APPS, VERTICAL_META, VERTICALS, type Vertical } from "@/server/sim/definition";

const APP_NOTES: Record<Vertical, string> = {
  product: "Analytics, the feedback repository, the roadmap board, capacity planning and your documents, with Compass, the AI product strategist.",
  customer: "Accounts, tickets, contracts, the knowledge base and the status board, with Relay, the AI customer success assistant.",
  finance: "The invoice inbox, purchase orders, the vendor master, the ledger and the workbench, with Tally, the AI finance analyst.",
  engineering: "The repository, the pipeline, metrics, logs, infrastructure and a simulated terminal, with Patch, the AI engineering assistant.",
};

export default async function WorkspacePage({ params }: { params: Promise<{ vertical: string }> }) {
  const { vertical: raw } = await params;
  if (!(VERTICALS as readonly string[]).includes(raw)) notFound();
  const vertical = raw as Vertical;
  const actor = await requireActor();
  // Server-side check: typing another department's URL does not open it.
  if (!canAccessVertical(actor, vertical)) notFound();
  const ctx = await learnerContext(actor);
  const scenarios = ctx.scenarios.filter((s) => s.vertical === vertical);
  const modules = ctx.modules.filter((m) => m.vertical === vertical);
  const playable = new Set(scenarios.map((s) => s.moduleCode));

  return (
    <div data-vertical={vertical}>
      <PageHeader title={VERTICAL_META[vertical].studio} description={`${VERTICAL_META[vertical].department} at ${ATLAS.company}. ${APP_NOTES[vertical]}`}>
        <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Applications in this workspace">
          {VERTICAL_APPS[vertical].map((a) => (
            <li key={a.key} className="tag">
              {a.label}
            </li>
          ))}
        </ul>
        <div className="mt-5 h-[3px] w-16 rounded-full bg-accent" aria-hidden="true" />
      </PageHeader>
      <div className="px-6 py-7 lg:px-8">
        <Section title="Simulations" description={`${scenarios.length} playable. Each takes place at Atlas and uses the applications above.`}>
          {scenarios.length ? (
            <ul className="panel divide-y divide-line">
              {scenarios.map((s) => (
                <ScenarioRow key={s.id} s={s} resume={ctx.open.get(s.id)} assignment={ctx.pending.get(s.id)} last={ctx.last.get(s.id)} />
              ))}
            </ul>
          ) : (
            <Empty title="No simulations published yet">A content reviewer publishes simulations for this workspace from the Scenario Studio.</Empty>
          )}
        </Section>

        <Section
          title="Module catalogue"
          description="The topics this workspace is designed to cover. A module is playable once a scenario for it has been reviewed and published."
        >
          <div className="panel overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th scope="col">Module</th>
                  <th scope="col">Topic</th>
                  <th scope="col">What it practises</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {modules.map((m) => (
                  <tr key={m.code}>
                    <td className="num whitespace-nowrap">{m.code}</td>
                    <td className="font-semibold">{m.title}</td>
                    <td className="text-ink-2">{m.summary}</td>
                    <td>{playable.has(m.code) ? <span className="tag tag-good">Playable</span> : <span className="tag">Not yet authored</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      </div>
    </div>
  );
}
