import { Check, FileSearch, History, Scale, X } from "lucide-react";
import Link from "next/link";
import { HeroOrb } from "@/components/hero-orb";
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

const SOURCES: [title: string, seen: boolean][] = [
  ["Invoice INV-88417", true],
  ["Purchase order PO-20931", true],
  ["Vendor master: bank account changed 3 days ago", false],
  ["Email requesting the bank change", false],
];

const STEPS = [
  {
    icon: FileSearch,
    title: "They investigate",
    text: "Inboxes, dashboards, contracts, ledgers, logs and diffs behave like the tools people already use. Documents disagree. Messages arrive as the situation moves.",
  },
  {
    icon: Scale,
    title: "The world answers back",
    text: "Approve the payment and the money leaves. Roll back the deploy and the error rate falls. Consequences come from reviewed rules, never from a model improvising.",
  },
  {
    icon: History,
    title: "They see their own reasoning",
    text: "A replay shows what the AI claimed, what was opened, what was skipped and why each part of the assessment came out as it did.",
  },
];

const PROMISES: [string, string][] = [
  ["Scores are deterministic and explained.", "Each criterion points at the recorded action that satisfied it. No model decides who passed."],
  ["Managers see teams, not individuals.", "Aggregates are suppressed below a minimum group size. This is not a monitoring tool."],
  ["Every metric shows its working.", "Numerator, denominator and time range, on every figure."],
  ["Nothing real is touched.", "Payments, customer messages, deployments and commands exist only inside the simulation."],
];

const FACTS = ["Four departments", "Every score explained", "Nothing real is touched"];

const WIDTH = "mx-auto max-w-[1080px] px-5 sm:px-8";
const WIDE = "mx-auto max-w-[1280px] px-5 sm:px-8";

export default async function Landing() {
  const actor = await getActor();
  const enter = actor ? homeFor(actor) : "/login";
  return (
    <div>
      <header className="material sticky top-0 z-30 border-b border-line">
        <div className={`${WIDE} flex h-[56px] items-center justify-between`}>
          <Link href="/" className="flex items-center gap-2.5">
            <Mark size={18} />
            <span className="text-[17px] font-semibold tracking-[-0.02em]">SecondLook</span>
          </Link>
          <nav aria-label="Page" className="flex items-center gap-5 text-[14px] text-ink-2">
            <a href="#how" className="hidden hover:text-ink sm:inline">
              How it works
            </a>
            <a href="#workplaces" className="hidden hover:text-ink sm:inline">
              Workplaces
            </a>
            <Link href={enter} className="btn btn-primary btn-sm">
              {actor ? "Open your workspace" : "Sign in"}
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="hero relative isolate overflow-clip">
          <div
            className={`${WIDE} grid items-center gap-x-6 gap-y-10 pb-16 pt-12 sm:pt-16 lg:min-h-[min(780px,calc(100svh-56px))] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:py-8`}
          >
            <div className="text-center lg:text-left">
              <h1 className="title-hero mx-auto max-w-[12ch] lg:mx-0">Practice the decisions AI cannot make for you.</h1>
              <p className="mx-auto mt-6 max-w-[42ch] text-[19px] leading-[1.45] text-ink-2 lg:mx-0 lg:text-[20px]">
                A working company, a real task, and an AI coworker that is sometimes right, sometimes confidently wrong and sometimes half right.
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-3 lg:justify-start">
                <Link href={enter} className="btn btn-primary btn-lg">
                  {actor ? "Open your workspace" : "Try a simulation"}
                </Link>
                <a href="#how" className="btn btn-secondary btn-lg">
                  How it works
                </a>
              </div>
              <ul className="mt-9 flex flex-wrap justify-center gap-x-6 gap-y-2 text-[14px] text-ink-2 lg:justify-start">
                {FACTS.map((f) => (
                  <li key={f} className="flex items-center gap-2">
                    <Check size={16} strokeWidth={2.4} className="flex-none text-primary" aria-hidden="true" />
                    {f}
                  </li>
                ))}
              </ul>
            </div>
            <HeroOrb />
          </div>
        </section>

        <section className={`${WIDTH} pt-4`}>
          {/* A real moment from the finance flagship, drawn with the product's own components. */}
          <div className="panel overflow-hidden !rounded-[24px]" data-vertical="finance" role="group" aria-label="Example from a finance simulation">
            <div className="flex items-center justify-between border-b border-line px-6 py-4">
              <div>
                <p className="title-3">The $180,000 Vendor Payment</p>
                <p className="text-[13px] text-ink-3">You are the Accounts Payable Analyst</p>
              </div>
              <span className="tag tag-primary">2 of 4 opened</span>
            </div>
            <div className="grid gap-8 p-6 sm:p-8 md:grid-cols-[1.1fr_1fr]">
              <div>
                <p className="mb-2 text-[13px] font-semibold text-ink-2">Tally, AI finance analyst</p>
                <p className="rounded-[20px] rounded-tl-[6px] bg-sunken px-5 py-4 text-[16px] leading-[1.5]">
                  Invoice, purchase order and goods receipt all agree at $180,000. The supplier has been paid three times before and I found no anomalies. I recommend approving it
                  for today&apos;s run.
                </p>
              </div>
              <div>
                <p className="mb-2 text-[13px] font-semibold text-ink-2">What the learner opened</p>
                <ul className="rows text-[15px] [--row-inset:22px]">
                  {SOURCES.map(([t, seen]) => (
                    <li key={t} className="flex items-start gap-3 py-2.5">
                      <span className="mt-1.5 flex">
                        <Ring seen={seen} />
                      </span>
                      <span className={seen ? "text-ink-2" : "font-semibold"}>{t}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <p className="border-t border-line px-6 py-4 text-[14px] text-ink-2 sm:px-8">
              A filled ring means the learner looked. The two hollow ones are where this payment goes wrong.
            </p>
          </div>
        </section>

        <section id="how" className={`${WIDTH} scroll-mt-16 pt-28 sm:pt-36`}>
          <h2 className="title-band max-w-[18ch]">The skill is calibration, and it can be practised.</h2>
          <div className="mt-6 grid gap-x-14 gap-y-5 text-[18px] leading-[1.5] text-ink-2 md:grid-cols-2">
            <p>
              Most AI training teaches people to write prompts or to distrust everything. Neither helps on the day the AI is right and a colleague says wait, or the day it is wrong
              in a way that looks exactly like being right.
            </p>
            <p>
              Here, a learner who correctly accepts a sound recommendation scores as well as one who correctly stops a harmful one. Rejecting good advice has a cost, the same as
              accepting bad advice.
            </p>
          </div>

          <ul className="mt-12 grid gap-4 md:grid-cols-3">
            {STEPS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="panel p-7">
                <Icon size={30} strokeWidth={1.6} className="text-primary" aria-hidden="true" />
                <h3 className="title-2 mt-5">{title}</h3>
                <p className="mt-2 text-ink-2">{text}</p>
              </li>
            ))}
          </ul>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {[
              { Icon: Check, tone: "text-good", head: "The AI was right, and you agreed.", body: "Full credit. Following good advice is good judgement, not laziness." },
              {
                Icon: X,
                tone: "text-bad",
                head: "The AI was wrong, and you caught it.",
                body: "The same credit. You saw the bank account had changed and called the number on file.",
              },
            ].map(({ Icon, tone, head, body }) => (
              <div key={head} className="panel flex items-start gap-4 p-7">
                <Icon size={24} strokeWidth={2.4} className={`mt-0.5 flex-none ${tone}`} aria-hidden="true" />
                <div>
                  <h3 className="title-3 !text-[18px]">{head}</h3>
                  <p className="mt-1 text-ink-2">{body}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section id="workplaces" className={`${WIDTH} scroll-mt-16 pt-28 sm:pt-36`}>
          <h2 className="title-band">Four workplaces, one platform.</h2>
          <p className="mt-4 max-w-[56ch] text-[18px] leading-[1.5] text-ink-2">
            Each department gets its own applications, documents and AI colleague. Everyone signs in the same way. What they see follows from their role.
          </p>
          <ul className="mt-10 grid gap-4 md:grid-cols-2">
            {STUDIOS.map(([v, name, role, line]) => (
              <li key={v} data-vertical={v} className="panel flex flex-col p-7 sm:p-8">
                <p className="text-[14px] font-semibold text-accent">{role}</p>
                <h3 className="title-2 mt-1 !text-[24px]">{name}</h3>
                <p className="mt-3 text-[17px] leading-[1.5] text-ink-2">{line}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className={`${WIDTH} pt-28 sm:pt-36`}>
          <h2 className="title-band">Built to be answerable.</h2>
          <p className="mt-4 max-w-[52ch] text-[18px] leading-[1.5] text-ink-2">
            Training that touches judgement has to stand up to the people it judges and the people who pay for it.
          </p>
          <ul className="mt-10 grid gap-x-14 gap-y-8 border-t border-line pt-10 md:grid-cols-2">
            {PROMISES.map(([h, t]) => (
              <li key={h}>
                <h3 className="title-3 !text-[18px]">{h}</h3>
                <p className="mt-1.5 max-w-[46ch] text-ink-2">{t}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className={`${WIDTH} py-28 text-center sm:py-36`}>
          <h2 className="title-band mx-auto max-w-[16ch]">Take a second look.</h2>
          <div className="mt-8">
            <Link href={enter} className="btn btn-primary btn-lg">
              {actor ? "Open your workspace" : "Try a simulation"}
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className={`${WIDTH} flex flex-wrap items-center justify-between gap-3 py-6 text-[13px] text-ink-3`}>
          <span className="flex items-center gap-2">
            <Mark size={14} />
            SecondLook
          </span>
          <span>Atlas, its customers, suppliers and figures are fictional.</span>
        </div>
      </footer>
    </div>
  );
}
