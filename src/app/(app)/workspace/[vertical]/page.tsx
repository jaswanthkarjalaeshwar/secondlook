import { notFound } from "next/navigation";
import { ScenarioRow } from "@/components/scenario-row";
import { Empty, PageBody, PageHeader, Section } from "@/components/ui/basics";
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
  const byModule = new Map(scenarios.map((s) => [s.moduleCode, s]));
  const unwritten = modules.filter((m) => !byModule.has(m.code));
  const done = scenarios.filter((s) => ctx.last.has(s.id)).length;

  return (
    <div data-vertical={vertical}>
      <PageHeader title={VERTICAL_META[vertical].studio} description={`${VERTICAL_META[vertical].department} at ${ATLAS.company}. ${APP_NOTES[vertical]}`}>
        <ul className="mt-5 flex flex-wrap gap-1.5" aria-label="Applications in this workspace">
          {VERTICAL_APPS[vertical].map((a) => (
            <li key={a.key} className="tag !bg-control">
              <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
              {a.label}
            </li>
          ))}
        </ul>
      </PageHeader>
      <PageBody>
        <Section
          title="Simulations"
          description={`${scenarios.length} playable, one for each topic this workspace covers. Each takes place at Atlas and uses the applications above.`}
          aside={
            <span className="num text-[14px] text-ink-2">
              {done} of {scenarios.length} completed
            </span>
          }
        >
          {scenarios.length ? (
            <ul className="panel rows">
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
          description={`The topics this workspace is designed to cover.${unwritten.length ? " A topic becomes playable once a scenario for it has been reviewed and published." : ""}`}
        >
          <ul className="panel rows">
            {modules.map((m) => {
              const s = byModule.get(m.code);
              return (
                <li key={m.code} className="grid gap-x-5 gap-y-1 px-5 py-3 sm:grid-cols-[64px_1fr_auto] sm:items-center">
                  <span className="num text-[13px] text-ink-3">{m.code}</span>
                  <span className="min-w-0">
                    <span className="block font-medium">{m.title}</span>
                    <span className="block text-[14px] text-ink-2">{m.summary}</span>
                  </span>
                  <span>
                    {!s ? (
                      <span className="tag">Not yet authored</span>
                    ) : ctx.last.has(s.id) ? (
                      <span className="tag tag-good">Completed</span>
                    ) : (
                      <span className="tag tag-primary">Playable</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </Section>
      </PageBody>
    </div>
  );
}
