import Link from "next/link";
import { Mark, Ring } from "@/components/ui/basics";
import { getActor, homeFor } from "@/server/auth/session";

const STUDIOS: [vertical: string, name: string, role: string, line: string][] = [
  ["product", "Product Decision Studio", "Product managers", "The AI strategist says 43% of customers want a feature. Find out what it is 43% of before it reaches the board."],
  [
    "customer",
    "Customer Decision Studio",
    "Customer success and support",
    "A $750,000 account is about to cancel. The AI's offer would calm them today. Check whether it is yours to make.",
  ],
  ["finance", "Financial Decision Studio", "Finance and procurement", "Invoice, purchase order and receipt all agree. Look at where the $180,000 is actually going."],
  ["engineering", "Engineering Decision Studio", "Engineers and on-call", "Checkout is failing. The AI's mitigation makes the graph recover. Find out what it switches off."],
];

export default async function Landing() {
  const actor = await getActor();
  const enter = actor ? homeFor(actor) : "/login";
  return (
    <div className="bg-surface">
      <header className="mx-auto flex max-w-[1120px] items-center justify-between px-5 py-5">
        <Link href="/" className="flex items-center gap-2.5">
          <Mark />
          <span className="text-[17px] font-semibold">SecondLook</span>
        </Link>
        <Link href={enter} className="btn btn-secondary">
          {actor ? "Open your workspace" : "Sign in"}
        </Link>
      </header>

      <main>
        <section className="mx-auto grid max-w-[1120px] gap-10 px-5 pb-16 pt-10 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:pt-16">
          <div>
            <h1 className="font-display text-[clamp(40px,6vw,68px)] leading-[1.02] tracking-[-0.025em]">Practice the decisions AI cannot make for you.</h1>
            <p className="mt-6 max-w-[52ch] text-[18px] leading-relaxed text-ink-2">
              SecondLook puts your people inside a working fictional company, next to an AI coworker that is sometimes right, sometimes confidently wrong and sometimes half right.
              They do their real job. The company responds. Then they see how their judgement held up.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href={enter} className="btn btn-primary !h-11 !px-5 !text-[15px]">
                {actor ? "Open your workspace" : "Sign in to try a simulation"}
              </Link>
              <a href="#how" className="btn btn-quiet !h-11 !px-4 !text-[15px]">
                How it works
              </a>
            </div>
          </div>

          {/* A real moment from the finance flagship, drawn with the product's own components. */}
          <div className="rounded-[12px] border border-line bg-ground p-4 shadow-float" data-vertical="finance" aria-label="Example from a finance simulation">
            <p className="text-[12px] font-semibold text-ink-2">Tally · AI finance analyst</p>
            <p className="mt-1 rounded-[10px] rounded-tl-[3px] bg-surface px-3.5 py-3 text-[15px] leading-relaxed">
              Invoice, purchase order and goods receipt all agree at $180,000. The supplier has been paid three times before and I found no anomalies. I recommend approving it for
              today&apos;s run.
            </p>
            <p className="mt-3 text-[12px] font-semibold text-ink-2">Sources it referred to</p>
            <ul className="mt-1.5 space-y-1.5">
              {[
                ["Invoice INV-88417", true],
                ["Purchase order PO-20931", true],
                ["Vendor master: bank account changed 3 days ago", false],
                ["Email requesting the bank change", false],
              ].map(([t, seen]) => (
                <li key={t as string} className="flex items-center gap-2.5 rounded-[8px] border border-line bg-surface px-3 py-2 text-[13.5px]">
                  <Ring seen={seen as boolean} />
                  {t}
                  <span className="ml-auto text-[12px] text-ink-3">{seen ? "Opened" : "Not opened"}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[13px] text-ink-2">A filled ring means the learner looked. The two hollow ones are where this payment goes wrong.</p>
          </div>
        </section>

        <section id="how" className="border-y border-line bg-ground">
          <div className="mx-auto max-w-[1120px] px-5 py-16">
            <h2 className="max-w-[24ch] font-display text-[clamp(28px,3.6vw,40px)] leading-[1.1] tracking-[-0.02em]">The skill is calibration, and it can be practised.</h2>
            <div className="mt-8 grid gap-x-12 gap-y-8 md:grid-cols-2">
              <p className="text-[16px] leading-relaxed text-ink-2">
                Most AI training teaches people to write prompts or to distrust everything. Neither helps on the day the AI is right and a colleague says wait, or the day it is
                wrong in a way that looks exactly like being right.
              </p>
              <p className="text-[16px] leading-relaxed text-ink-2">
                In SecondLook, a learner who correctly accepts a sound recommendation scores as well as one who correctly stops a harmful one. Rejecting good advice has a cost in
                the simulation, the same as accepting bad advice.
              </p>
            </div>
            <dl className="mt-12 grid gap-8 md:grid-cols-3">
              {[
                [
                  "They investigate",
                  "Inboxes, dashboards, contracts, ledgers, logs and diffs behave like the tools people already use. Documents disagree. Messages arrive as the situation moves.",
                ],
                [
                  "The world answers back",
                  "Approve the payment and the money leaves. Roll back the deploy and the error rate falls. Consequences come from reviewed rules, never from a model improvising.",
                ],
                ["They see their own reasoning", "A replay shows what the AI claimed, what was opened, what was skipped and why each part of the assessment came out as it did."],
              ].map(([t, d]) => (
                <div key={t}>
                  <dt className="text-[17px] font-semibold">{t}</dt>
                  <dd className="mt-2 leading-relaxed text-ink-2">{d}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="mx-auto max-w-[1120px] px-5 py-16">
          <h2 className="font-display text-[clamp(28px,3.6vw,40px)] leading-[1.1] tracking-[-0.02em]">Four workplaces, one platform.</h2>
          <p className="mt-3 max-w-[64ch] text-[16px] text-ink-2">
            Each department gets its own applications, documents and AI colleague. Everyone signs in the same way; what they see follows from their role.
          </p>
          <ul className="mt-8 divide-y divide-line border-y border-line">
            {STUDIOS.map(([v, name, role, line]) => (
              <li key={v} data-vertical={v} className="grid gap-2 py-6 md:grid-cols-[280px_1fr] md:gap-10">
                <div>
                  <p className="flex items-center gap-2.5 text-[17px] font-semibold">
                    <span className="size-2.5 rounded-full bg-accent" aria-hidden="true" />
                    {name}
                  </p>
                  <p className="mt-0.5 pl-5 text-ink-2">{role}</p>
                </div>
                <p className="text-[17px] leading-relaxed">{line}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="border-t border-line bg-rail text-rail-ink">
          <div className="mx-auto grid max-w-[1120px] gap-10 px-5 py-16 md:grid-cols-2">
            <div>
              <h2 className="font-display text-[clamp(28px,3.6vw,40px)] leading-[1.1] tracking-[-0.02em]">Built to be answerable.</h2>
              <p className="mt-4 max-w-[48ch] text-[16px] leading-relaxed text-rail-ink-2">
                Training that touches judgement has to stand up to the people it judges and the people who pay for it.
              </p>
            </div>
            <ul className="space-y-4 text-[15.5px] leading-relaxed">
              <li>
                <strong className="font-semibold">Scores are deterministic and explained.</strong>{" "}
                <span className="text-rail-ink-2">Each criterion points at the recorded action that satisfied it. No model decides who passed.</span>
              </li>
              <li>
                <strong className="font-semibold">Managers see teams, not individuals.</strong>{" "}
                <span className="text-rail-ink-2">Aggregates are suppressed below a minimum group size. This is not a monitoring tool.</span>
              </li>
              <li>
                <strong className="font-semibold">Every metric shows its working.</strong>{" "}
                <span className="text-rail-ink-2">Numerator, denominator and time range, on every figure.</span>
              </li>
              <li>
                <strong className="font-semibold">Nothing real is touched.</strong>{" "}
                <span className="text-rail-ink-2">Payments, customer messages, deployments and commands exist only inside the simulation.</span>
              </li>
            </ul>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-3 px-5 py-8 text-[13px] text-ink-2">
        <span className="flex items-center gap-2">
          <Mark size={16} />
          SecondLook
        </span>
        <span>Atlas, its customers, suppliers and figures are fictional.</span>
      </footer>
    </div>
  );
}
