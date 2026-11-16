import { redirect } from "next/navigation";
import { finishOnboarding } from "@/app/actions";
import { Mark, VERTICAL_LABEL } from "@/components/ui/basics";
import { homeFor, requireActor } from "@/server/auth/session";
import { VERTICAL_META } from "@/server/sim/definition";

export const metadata = { title: "Welcome" };

export default async function Welcome() {
  const actor = await requireActor();
  if (actor.onboarded) redirect(homeFor(actor));
  // Role selection is offered only where the organization has granted more than one workspace
  // and has not already fixed a primary one.
  const choices = !actor.primaryVertical && actor.verticals.length > 1 ? actor.verticals : [];

  return (
    <main className="mx-auto max-w-[680px] px-5 py-14">
      <div className="flex items-center gap-2.5">
        <Mark />
        <span className="text-[17px] font-semibold">SecondLook</span>
      </div>
      <h1 className="mt-10 font-display text-[40px] leading-[1.08] tracking-[-0.02em]">Welcome, {actor.name.split(" ")[0]}.</h1>
      <p className="mt-4 max-w-[60ch] text-[16px] leading-relaxed text-ink-2">
        You will work through situations from a fictional company called Atlas, alongside an AI coworker. Sometimes it is right. Sometimes it is confidently wrong. Sometimes it is
        partly right. The work is telling which, and deciding what to do.
      </p>

      <ol className="mt-9 space-y-5">
        {[
          [
            "You do the job",
            "Open the documents, question the AI, take the actions your role would take. Nothing is multiple choice until the final decision, and you explain that one.",
          ],
          ["The world responds", "What you do changes the simulated company. Consequences follow from your actions, not from a script that plays regardless."],
          ["You see why", "Afterwards you get a replay of what you looked at, what the AI claimed, and how each part of your judgement held up."],
        ].map(([h, t], i) => (
          <li key={h} className="grid grid-cols-[28px_1fr] gap-3">
            <span className="num mt-0.5 flex size-7 items-center justify-center rounded-full border border-line-strong text-[13px]" aria-hidden="true">
              {i + 1}
            </span>
            <div>
              <p className="text-[15px] font-semibold">{h}</p>
              <p className="mt-0.5 text-ink-2">{t}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-9 rounded-[10px] border border-line bg-surface p-5">
        <h2 className="text-[15px] font-semibold">What is recorded</h2>
        <p className="mt-1 text-ink-2">
          Your actions inside a simulation and your results. You can see all of it under My progress, export it, and clear your coaching notes. Your manager sees team totals, not
          your individual answers.
        </p>
      </div>

      <form action={finishOnboarding} className="mt-8">
        {choices.length ? (
          <fieldset className="mb-6">
            <legend className="text-[15px] font-semibold">Which workspace is your main one?</legend>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {choices.map((v, i) => (
                <label
                  key={v}
                  data-vertical={v}
                  className="flex cursor-pointer items-start gap-3 rounded-[8px] border border-line-strong bg-surface p-3 has-[:checked]:border-primary has-[:checked]:bg-primary-soft"
                >
                  <input type="radio" name="vertical" value={v} defaultChecked={i === 0} className="mt-1 accent-[var(--primary)]" />
                  <span>
                    <span className="block font-semibold">{VERTICAL_META[v].studio}</span>
                    <span className="text-[13px] text-ink-2">{VERTICAL_LABEL[v]}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        ) : actor.primaryVertical ? (
          <p className="mb-6 text-ink-2">
            Your workspace is the <strong className="text-ink">{VERTICAL_META[actor.primaryVertical].studio}</strong>, set by your organization.
          </p>
        ) : null}
        <button type="submit" className="btn btn-primary">
          Enter your workspace
        </button>
      </form>
    </main>
  );
}
