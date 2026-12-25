import Link from "next/link";
import { redirect } from "next/navigation";
import { ScenarioRow } from "@/components/scenario-row";
import { Empty, PageBody, PageHeader, Section, Stat, Stats } from "@/components/ui/basics";
import { homeFor, requireActor } from "@/server/auth/session";
import { learnerContext } from "@/server/learner/home";
import { VERTICAL_META } from "@/server/sim/definition";

export const metadata = { title: "Home" };

const LEVEL: Record<string, number> = { foundation: 0, intermediate: 1, advanced: 2 };
const SUGGESTIONS = 4;

export default async function HomePage() {
  const actor = await requireActor();
  if (!actor.verticals.length) redirect(homeFor(actor) === "/home" ? "/library" : homeFor(actor));
  const ctx = await learnerContext(actor);
  const done = ctx.runs.filter((r) => r.run.status === "completed" && r.score !== null);
  const assigned = ctx.scenarios.filter((s) => ctx.pending.has(s.id));
  const inProgress = ctx.scenarios.filter((s) => ctx.open.has(s.id) && !ctx.pending.has(s.id));
  const focus = ctx.memory.filter((m) => m.kind === "practice_focus").map((m) => m.content);
  const primary = actor.primaryVertical ?? actor.verticals[0];

  // What to try next: scenarios that exercise something from the learner's own notes first, then easier before harder.
  const overlap = (s: { competencies: string[] }) => s.competencies.filter((c) => focus.some((f) => f.toLowerCase().includes(c.toLowerCase()))).length;
  const fresh = ctx.scenarios
    .filter((s) => !ctx.pending.has(s.id) && !ctx.open.has(s.id) && !ctx.last.has(s.id))
    .sort((a, b) => Number(b.vertical === primary) - Number(a.vertical === primary) || overlap(b) - overlap(a) || LEVEL[a.difficulty] - LEVEL[b.difficulty]);

  return (
    <>
      <PageHeader
        title={`Good to see you, ${actor.name.split(" ")[0]}`}
        description={`${actor.title} · ${VERTICAL_META[primary].studio}`}
        actions={
          <Link href={`/workspace/${primary}`} className="btn btn-secondary">
            Open your studio
          </Link>
        }
      />
      <PageBody>
        <Stats>
          <Stat label="Assigned to you" value={assigned.length} basis={assigned.length ? "Waiting to be completed" : "Nothing outstanding"} />
          <Stat label="In progress" value={ctx.open.size} basis="Paused or unfinished" />
          <Stat label="Completed" value={done.length} basis="Sessions with a result" />
          <Stat label="Latest result" value={done[0]?.score ?? "None"} basis={done[0] ? done[0].title : "Complete a simulation"} />
        </Stats>

        {assigned.length || inProgress.length ? (
          <Section title="Pick up here" description="Assigned work first, then anything you left unfinished.">
            <ul className="panel rows">
              {[...assigned, ...inProgress].map((s) => (
                <ScenarioRow key={s.id} s={s} resume={ctx.open.get(s.id)} assignment={ctx.pending.get(s.id)} last={ctx.last.get(s.id)} showVertical={actor.verticals.length > 1} />
              ))}
            </ul>
          </Section>
        ) : null}

        {focus.length ? (
          <Section title="Worth practising" description="From your recent sessions. These notes are yours. Clear them any time under My progress.">
            <ul className="flex flex-wrap gap-2">
              {focus.map((f) => (
                <li key={f} className="tag tag-primary !px-3.5 !py-1.5 !text-[13.5px]">
                  {f}
                </li>
              ))}
            </ul>
          </Section>
        ) : null}

        <Section
          title="Suggested next"
          description="Optional practice in your workspace. Practice sessions do not count as assessments."
          aside={
            fresh.length > SUGGESTIONS ? (
              <Link href="/library" className="btn btn-link">
                See all {ctx.scenarios.length}
              </Link>
            ) : null
          }
        >
          {fresh.length ? (
            <ul className="panel rows">
              {fresh.slice(0, SUGGESTIONS).map((s) => (
                <ScenarioRow key={s.id} s={s} showVertical={actor.verticals.length > 1} />
              ))}
            </ul>
          ) : (
            <Empty
              title="You have tried everything available"
              action={
                <Link href="/library" className="btn btn-secondary">
                  Open the library
                </Link>
              }
            >
              New simulations appear here when your organization publishes them. You can replay any scenario from the library.
            </Empty>
          )}
        </Section>
      </PageBody>
    </>
  );
}
