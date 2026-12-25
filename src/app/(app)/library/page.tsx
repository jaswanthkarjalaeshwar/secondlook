import { LibraryBrowser } from "@/components/library-browser";
import { ScenarioRow } from "@/components/scenario-row";
import { PageBody, PageHeader } from "@/components/ui/basics";
import { requireActor } from "@/server/auth/session";
import { learnerContext } from "@/server/learner/home";

export const metadata = { title: "Scenario library" };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ open?: string }> }) {
  const actor = await requireActor();
  const { open } = await searchParams;
  const ctx = await learnerContext(actor);
  const verticals = [...new Set(ctx.scenarios.map((s) => s.vertical))];
  const focus = ctx.scenarios.find((s) => s.id === open);
  return (
    <>
      <PageHeader title="Scenario library" description="Every simulation you can play. Only reviewed and published scenarios appear here." />
      <PageBody>
        <LibraryBrowser
          key={open}
          verticals={verticals}
          initialQuery={focus?.title}
          items={ctx.scenarios.map((s) => ({
            id: s.id,
            vertical: s.vertical,
            moduleCode: s.moduleCode,
            topic: s.topic,
            title: s.title,
            tagline: s.tagline,
            difficulty: s.difficulty,
            competencies: s.competencies,
            state: ctx.pending.has(s.id) ? "assigned" : ctx.open.has(s.id) ? "open" : ctx.last.has(s.id) ? "done" : "new",
            node: <ScenarioRow s={s} resume={ctx.open.get(s.id)} assignment={ctx.pending.get(s.id)} last={ctx.last.get(s.id)} />,
          }))}
        />
      </PageBody>
    </>
  );
}
