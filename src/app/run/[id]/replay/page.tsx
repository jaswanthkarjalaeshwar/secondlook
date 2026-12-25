import Link from "next/link";
import { notFound } from "next/navigation";
import { ReplayPlayer } from "@/components/sim/replay-player";
import { Mark } from "@/components/ui/basics";
import { AuthError } from "@/server/auth/permissions";
import { requireActor } from "@/server/auth/session";
import { reviewData } from "@/server/sim/review";

export const metadata = { title: "Decision replay" };

export default async function ReplayPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ step?: string }> }) {
  const { id } = await params;
  const { step } = await searchParams;
  const actor = await requireActor();
  const d = await reviewData(actor, id).catch((e) => {
    if (e instanceof AuthError) notFound();
    throw e;
  });
  return (
    <div className="min-h-dvh bg-ground" data-vertical={d.scenario.vertical}>
      <header className="material sticky top-0 z-20 border-b border-line">
        <div className="mx-auto flex max-w-[1100px] flex-wrap items-center justify-between gap-3 px-5 py-2.5">
          <Link href="/home" className="flex items-center gap-2.5">
            <Mark size={18} />
            <span className="font-semibold">SecondLook</span>
          </Link>
          <Link href={`/run/${id}/review`} className="btn btn-secondary btn-sm">
            Back to results
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-[1100px] px-5 pb-16 pt-8">
        <h1 className="title-1">Decision replay</h1>
        <p className="mt-2 max-w-[70ch] text-[16px] text-ink-2">
          {d.scenario.title}
          {d.isOwner ? "" : `, played by ${d.ownerName}`}. Rebuilt from the recorded event log, step by step. Scenario version {d.scenario.version}, rubric{" "}
          <span className="font-mono text-[13px]">{d.assessment.rubricVersion}</span>.
        </p>
        <section aria-labelledby="rp-objective" className="panel mt-6 px-6 py-5">
          <h2 id="rp-objective" className="text-[13px] font-semibold text-ink-2">
            The original objective
          </h2>
          <p className="mt-1 max-w-[78ch] text-[16px] font-medium">{d.objective}</p>
          <p className="mt-1.5 max-w-[78ch] text-[14px] text-ink-2">{d.brief}</p>
        </section>
        <ReplayPlayer
          explore={d.isOwner && !d.run.explorationOf ? { runId: id, lastSeq: d.lastExplorableSeq } : null}
          feedback={{ summary: d.coaching.summary, strengths: d.coaching.strengths, gaps: d.coaching.gaps, outcome: d.ending.title }}
          data={{
            timeline: d.timeline,
            available: d.available,
            chat: d.chat,
            opening: d.opening,
            coworker: d.scenario.coworker,
            criteria: d.assessment.criteria.map((c) => ({ label: c.label, met: c.met, step: c.evidence[0] ?? null, feedback: c.feedback })),
          }}
          initialStep={Number(step) || undefined}
        />
      </main>
    </div>
  );
}
