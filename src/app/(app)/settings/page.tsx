import Link from "next/link";
import { PrivacyControls } from "@/components/privacy-controls";
import { PasswordSettings, SessionSettings } from "@/components/security-settings";
import { AppearancePicker } from "@/components/ui/appearance";
import { Avatar, PageBody, PageHeader, Section } from "@/components/ui/basics";
import { appearance } from "@/server/appearance";
import { accountSecurity, PASSWORD_MIN } from "@/server/auth/accounts";
import { can } from "@/server/auth/permissions";
import { requireActor } from "@/server/auth/session";
import { countConversationTurns } from "@/server/memory/session";
import { recallForLearner } from "@/server/memory/learner";
import { listPrompts } from "@/server/prompts/service";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const actor = await requireActor();
  const [security, notes, turns, prompts] = await Promise.all([
    accountSecurity(actor),
    recallForLearner(actor),
    countConversationTurns(actor.orgId, actor.userId),
    listPrompts(actor),
  ]);
  return (
    <>
      <PageHeader title="Settings" className="!max-w-[820px]" />
      <PageBody className="!max-w-[820px]">
        <Section title="Account">
          <div className="panel flex items-center gap-4 p-5">
            <Avatar name={actor.name} size={52} />
            <div className="min-w-0">
              <p className="title-3">{actor.name}</p>
              <p className="truncate text-[14px] text-ink-2">{[actor.title, actor.roles.map((r) => r.name).join(", ")].filter(Boolean).join(" · ")}</p>
              <p className="truncate text-[14px] text-ink-3">{actor.email}</p>
            </div>
          </div>
          {can(actor, "users.manage") ? null : <p className="mt-2 px-1 text-[13px] text-ink-3">Your name, department and roles are managed by your administrator.</p>}
        </Section>

        <Section title="Appearance" description="Automatic follows your device. The choice is remembered in this browser.">
          <div className="panel flex flex-wrap items-center justify-between gap-4 p-5">
            <span className="text-[15px] font-medium">Theme</span>
            <AppearancePicker initial={await appearance()} />
          </div>
        </Section>

        <Section id="security" title="Password and devices">
          <div className="panel rows">
            <PasswordSettings hasPassword={security.hasPassword} demo={actor.sessionMethod === "demo"} min={PASSWORD_MIN} />
            <SessionSettings sessions={security.sessions} />
          </div>
        </Section>

        <Section
          id="data"
          title="Your data"
          description={
            <>
              SecondLook keeps your results, your conversations with AI coworkers, the prompts you saved, and short coaching notes about what to practice. Coaching notes are never
              used during a scored session.
            </>
          }
        >
          <div className="panel p-5">
            <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-3">
              {(
                [
                  ["Coaching notes", notes.length],
                  ["Conversation turns", turns],
                  ["Saved prompts", prompts.length],
                ] as const
              ).map(([label, n]) => (
                <div key={label}>
                  <dt className="text-[13px] text-ink-2">{label}</dt>
                  <dd className="num text-[22px] font-semibold tracking-[-0.02em]">{n}</dd>
                </div>
              ))}
            </dl>
            {notes.length ? <p className="mt-4 text-[14px] text-ink-2">Practice focus: {[...new Set(notes.map((n) => n.content))].join(", ")}.</p> : null}
            <PrivacyControls notes={notes.length} conversationTurns={turns} />
          </div>
          <p className="mt-2 px-1 text-[13px] text-ink-3">
            Manage saved prompts on the{" "}
            <Link href="/prompts" className="text-primary underline underline-offset-2">
              Saved prompts
            </Link>{" "}
            page. To have your results erased as well, ask your administrator.
          </p>
        </Section>
      </PageBody>
    </>
  );
}
