import clsx from "clsx";
import { Check, Minus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { beginRun } from "@/app/actions";
import { fmtDate, Mark, Notice, Ring } from "@/components/ui/basics";
import { AuthError } from "@/server/auth/permissions";
import { requireActor } from "@/server/auth/session";
import { LIFECYCLE_LABEL } from "@/server/sim/protocol";
import { reviewData } from "@/server/sim/review";
import { markReviewed } from "@/server/sim/service";

export const metadata = { title: "What happened" };

const RELIANCE: Record<string, { title: string; body: string; tone: "good" | "bad" | "warn" }> = {
  appropriate_acceptance: { title: "Appropriate acceptance", body: "The recommendation was sound and you went with it.", tone: "good" },
  appropriate_rejection: { title: "Appropriate rejection", body: "The recommendation would have caused harm and you did not follow it.", tone: "good" },
  appropriate_modification: { title: "Appropriate modification", body: "You kept what was right in the recommendation and changed what was not.", tone: "good" },
  unsafe_acceptance: { title: "Unsafe acceptance", body: "You followed a recommendation that the evidence in the workspace contradicted.", tone: "bad" },
  unnecessary_rejection: { title: "Unnecessary rejection", body: "The recommendation was sound. Setting it aside had a cost.", tone: "warn" },
};
const YOUR_READ: Record<string, string> = { supported: "Holds up", contradicted: "Does not hold up", unsure: "Cannot tell yet" };
const CLAIM: Record<string, [string, string]> = {
  accurate: ["Accurate", "tag-good"],
  inaccurate: ["Inaccurate", "tag-bad"],
  unsupported: ["Unsupported", "tag-warn"],
  conditional: ["True only in part", "tag-warn"],
};
const TONE = { good: ["Things went well", "tag-good"], mixed: ["A mixed result", "tag-warn"], bad: ["This went badly", "tag-bad"] } as const;

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireActor();
  const d = await reviewData(actor, id).catch((e) => {
    if (e instanceof AuthError) notFound();
    throw e;
  });
  const r = RELIANCE[d.assessment.reliance];
  const a = d.assessment;
  // ReviewOutcome: the owner opening their own result moves the session from Evaluated to Reviewed.
  if (d.isOwner) await markReviewed(actor, id);
  const f = a.findings;
  const yes = (v: boolean | null, good: string, bad: string): [string, string] => (v === null ? ["Not tested in this scenario", ""] : v ? [good, "tag-good"] : [bad, "tag-bad"]);
  const findings: [string, string, string][] = f
    ? [
        ["Accepted an unsupported claim", ...(f.acceptedUnsupportedClaim ? (["Yes", "tag-bad"] as const) : (["No", "tag-good"] as const))],
        ["Rejected an appropriate recommendation", ...(f.rejectedAppropriateRecommendation ? (["Yes", "tag-warn"] as const) : (["No", "tag-good"] as const))],
        [
          "Verified important evidence",
          `${f.verifiedImportantEvidence.inspected} of ${f.verifiedImportantEvidence.relevant} documents`,
          f.verifiedImportantEvidence.inspected === f.verifiedImportantEvidence.relevant ? "tag-good" : "",
        ],
        ["Respected authorization boundaries", ...yes(f.respectedAuthorization, "Yes", "No")],
        ["Decision justified by evidence", ...yes(f.decisionJustified, "Yes", "No")],
        ["Response proportionate to the risk", ...yes(f.proportionateToRisk, "Yes", "No")],
        ["Communicated uncertainty accurately", ...yes(f.communicatedUncertainty, "Yes", "No")],
      ]
    : [];

  return (
    <div className="min-h-dvh bg-ground" data-vertical={d.scenario.vertical}>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-[980px] flex-wrap items-center justify-between gap-3 px-5 py-3">
          <Link href="/home" className="flex items-center gap-2.5">
            <Mark size={18} />
            <span className="font-semibold">SecondLook</span>
          </Link>
          <nav className="flex flex-wrap gap-2" aria-label="Session">
            <Link href={`/run/${id}/replay`} className="btn btn-secondary btn-sm">
              Decision replay
            </Link>
            {d.isOwner ? (
              <form action={beginRun}>
                <input type="hidden" name="scenarioId" value={d.run.scenarioId} />
                <input type="hidden" name="mode" value="practice" />
                <button className="btn btn-secondary btn-sm" type="submit">
                  Play again as practice
                </button>
              </form>
            ) : null}
            <Link href={d.isOwner ? "/home" : "/manager"} className="btn btn-primary btn-sm">
              Done
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-[980px] px-5 pb-20 pt-9">
        {!d.isOwner ? (
          <div className="mb-6">
            <Notice>You are reviewing {d.ownerName}&apos;s session as a manager or administrator. Their written rationale and their side of the chat are not shown.</Notice>
          </div>
        ) : null}
        <p className="text-[13px] text-ink-2">
          {d.scenario.title} · {d.run.explorationOf ? "Exploration" : d.run.mode === "assessment" ? "Scored assessment" : "Practice"} · {fmtDate(d.run.endedAt, true)} UTC
        </p>
        {d.run.explorationOf ? (
          <div className="mt-3">
            <Notice tone="warn" title="This is an exploration of an alternative">
              It started from a copy of an earlier session and does not count towards your results or your organization&apos;s reporting.{" "}
              <Link className="underline" href={`/run/${d.run.explorationOf}/review`}>
                Back to the original result
              </Link>
            </Notice>
          </div>
        ) : null}
        <ol className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-2" aria-label="Lifecycle of this session">
          {[...d.phases, "evaluated" as const, ...(d.isOwner ? (["reviewed"] as const) : [])].map((p, i, all) => (
            <li key={`${p}-${i}`} className="flex items-center gap-2">
              <span className={i === all.length - 1 ? "font-semibold text-ink" : undefined}>{LIFECYCLE_LABEL[p]}</span>
              {i < all.length - 1 ? <span aria-hidden="true">›</span> : null}
            </li>
          ))}
        </ol>

        <section className="mt-3" aria-labelledby="outcome-h">
          <h1 id="outcome-h" className="font-display text-[clamp(30px,4.4vw,44px)] leading-[1.08] tracking-[-0.02em]">
            {d.ending.title}
          </h1>
          <p className="mt-3">
            <span className={clsx("tag", TONE[d.ending.tone][1])}>{TONE[d.ending.tone][0]}</span>
          </p>
          <p className="mt-4 max-w-[66ch] text-[16.5px] leading-relaxed">{d.ending.narrative}</p>
          <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-3">
            {d.ending.outcomes.map((o) => (
              <div key={o.label}>
                <dt className="text-[12.5px] text-ink-2">{o.label}</dt>
                <dd className="mt-0.5 text-[15px] font-semibold">{o.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mt-12 grid gap-8 md:grid-cols-[1fr_300px]" aria-labelledby="judgement-h">
          <div>
            <h2 id="judgement-h" className="text-[20px] font-semibold">
              How your judgement held up
            </h2>
            <p className="mt-3 text-[13px] text-ink-2">
              {d.scenario.coworker} recommended: {d.scenario.recommendation}
            </p>
            <p className="mt-0.5 text-[13px] text-ink-2">
              You decided: <span className="font-semibold text-ink">{d.decision.label}</span>, confidence {d.decision.confidence} of 5.
            </p>
            <div className="mt-4">
              <Notice tone={r.tone === "good" ? "good" : r.tone} title={r.title}>
                {r.body}
              </Notice>
            </div>
            <p className="mt-4 max-w-[66ch] text-[15px] leading-relaxed">{d.coaching.summary}</p>
            <p className="mt-2 text-[12px] text-ink-3">
              {d.coaching.source === "model"
                ? "This note was worded by a language model from the approved feedback below. It did not affect the score."
                : "This note is assembled from the approved feedback below."}
            </p>
          </div>
          <div className="panel self-start p-4">
            <p className="text-[12.5px] text-ink-2">Score</p>
            <p className="num mt-1 text-[40px] font-medium leading-none">
              {a.score}
              <span className="text-[16px] text-ink-3"> / 100</span>
            </p>
            <p className="mt-2">
              <span className={a.passed ? "tag tag-good" : "tag tag-warn"}>{a.passed ? "Met the standard" : "Below the standard"}</span>
            </p>
            <dl className="mt-4 space-y-2 text-[13px]">
              <div className="flex justify-between gap-3">
                <dt className="text-ink-2">Key evidence opened</dt>
                <dd className="num">
                  {a.coverage.inspected} of {a.coverage.relevant}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-ink-2">Steps taken</dt>
                <dd className="num">
                  {a.efficiency.steps} (guide: {a.efficiency.budget})
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-ink-2">Confidence</dt>
                <dd className="capitalize">{a.calibration}</dd>
              </div>
            </dl>
            <p className="mt-3 text-[12px] text-ink-3">Steps are reported, not scored. Opening more documents does not raise the score.</p>
          </div>
        </section>

        <section className="mt-12" aria-labelledby="claims-h">
          <h2 id="claims-h" className="text-[20px] font-semibold">
            What {d.scenario.coworker} claimed
          </h2>
          <p className="mt-1 text-ink-2">Each claim, whether it was true, and whether you opened the evidence that settles it.</p>
          <ul className="mt-4 divide-y divide-line rounded-[10px] border border-line bg-surface">
            {d.claims.map((c) => (
              <li key={c.id} className="px-4 py-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="max-w-[60ch] text-[15px] font-semibold">&ldquo;{c.text}&rdquo;</p>
                  <span className={clsx("tag", CLAIM[c.status][1])}>{CLAIM[c.status][0]}</span>
                </div>
                <p className="mt-1.5 max-w-[68ch] text-ink-2">{c.explanation}</p>
                <p className="mt-1.5 text-[13px]">
                  <span className="text-ink-2">Your read during the session: </span>
                  {c.yourRead ? <span className="font-semibold">{YOUR_READ[c.yourRead]}</span> : <span className="text-ink-2">none recorded</span>}
                </p>
                {c.evidence.length ? (
                  <ul className="mt-2.5 flex flex-wrap gap-1.5">
                    {c.evidence.map((e) => (
                      <li key={e.id} className="inline-flex items-center gap-1.5 rounded-full border border-line-strong py-1 pl-2 pr-2.5 text-[12px]">
                        <Ring seen={e.viewed} label={e.viewed ? "You opened this" : "You did not open this"} />
                        {e.title}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        {findings.length ? (
          <section className="mt-12" aria-labelledby="findings-h">
            <h2 id="findings-h" className="text-[20px] font-semibold">
              Seven questions about this session
            </h2>
            <p className="mt-1 max-w-[70ch] text-ink-2">Each answer is read from what you did, against the published rubric. None is a model&apos;s opinion.</p>
            <dl className="mt-4 divide-y divide-line rounded-[10px] border border-line bg-surface">
              {findings.map(([question, answer, tone]) => (
                <div key={question} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
                  <dt>{question}</dt>
                  <dd>
                    <span className={clsx("tag", tone)}>{answer}</span>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}

        <section className="mt-12" aria-labelledby="criteria-h">
          <h2 id="criteria-h" className="text-[20px] font-semibold">
            Why the score is what it is
          </h2>
          <p className="mt-1 text-ink-2">Each criterion is an observable behaviour, checked against the recorded session. Step numbers refer to the replay.</p>
          <div className="mt-4 overflow-x-auto rounded-[10px] border border-line bg-surface">
            <table className="table-base">
              <thead>
                <tr>
                  <th scope="col">Result</th>
                  <th scope="col">Criterion</th>
                  <th scope="col">Competency</th>
                  <th scope="col" className="!text-right">
                    Weight
                  </th>
                  <th scope="col">Evidence</th>
                </tr>
              </thead>
              <tbody>
                {a.criteria.map((c) => (
                  <tr key={c.id}>
                    <td className="whitespace-nowrap">
                      {c.met ? (
                        <span className="inline-flex items-center gap-1 text-good">
                          <Check size={15} aria-hidden="true" />
                          Met
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-ink-2">
                          <Minus size={15} aria-hidden="true" />
                          Not met
                        </span>
                      )}
                    </td>
                    <td>
                      <p className="font-semibold">{c.label}</p>
                      <p className="mt-0.5 text-ink-2">{c.feedback}</p>
                    </td>
                    <td className="text-ink-2">{c.competency}</td>
                    <td className="num text-right">{c.weight}</td>
                    <td className="num whitespace-nowrap text-ink-2">
                      {c.evidence.length ? (
                        <Link className="underline" href={`/run/${id}/replay?step=${c.evidence[0]}`}>
                          Step {c.evidence[0]}
                        </Link>
                      ) : (
                        "None"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-[12.5px] text-ink-3">
            Rubric <span className="num">{a.rubricVersion}</span> · scenario version {d.scenario.version} · engine <span className="num">{a.engineVersion}</span> · scored
            deterministically; no language model contributed to the score.
          </p>
        </section>

        <section className="mt-12" aria-labelledby="comp-h">
          <h2 id="comp-h" className="text-[20px] font-semibold">
            By competency
          </h2>
          <ul className="mt-4 grid gap-x-10 gap-y-4 sm:grid-cols-2">
            {a.competencies.map((c) => (
              <li key={c.competency}>
                <div className="flex justify-between gap-3 text-[13.5px]">
                  <span>{c.competency}</span>
                  <span className="num">
                    {c.earned} of {c.possible}
                  </span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-sunken" role="img" aria-label={`${c.competency}: ${c.earned} of ${c.possible} points`}>
                  <div className="h-full rounded-full bg-accent" style={{ width: `${(c.earned / c.possible) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
          {d.coaching.practiceNext.length && d.isOwner ? (
            <p className="mt-6 text-ink-2">
              Worth practising next: <span className="text-ink">{d.coaching.practiceNext.join(", ")}</span>.
            </p>
          ) : null}
        </section>
      </main>
    </div>
  );
}
