import { redirect } from "next/navigation";
import { Shell, type NavItem } from "@/components/shell";
import { VERTICAL_LABEL } from "@/components/ui/basics";
import { appearance } from "@/server/appearance";
import { can } from "@/server/auth/permissions";
import { requireActor } from "@/server/auth/session";
import { library } from "@/server/content/service";
import { shellContext } from "@/server/learner/shell";

/** The signed-in shell. Navigation is decided here, on the server, from the actor's permissions. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor();
  if (!actor.onboarded) redirect("/welcome");

  const nav: NavItem[] = [];
  if (can(actor, "sim.play") && actor.verticals.length) nav.push({ href: "/home", label: "My desk", icon: "home", group: "Work", shortcut: "h" });
  for (const v of actor.verticals) nav.push({ href: `/workspace/${v}`, label: `${VERTICAL_LABEL[v]} studio`, icon: "workspace", group: "Work" });
  if (can(actor, "sim.play")) nav.push({ href: "/library", label: "Scenario library", icon: "library", group: "Work", shortcut: "l" });
  if (can(actor, "sim.play")) nav.push({ href: "/prompts", label: "Saved prompts", icon: "prompts", group: "Work", shortcut: "r" });
  if (can(actor, "sim.play") && actor.verticals.length) nav.push({ href: "/progress", label: "My progress", icon: "progress", group: "Work", shortcut: "p" });
  if (can(actor, "analytics.view_org")) nav.push({ href: "/admin", label: "Organization", icon: "org", group: "Manage", shortcut: "o" });
  if (can(actor, "team.view"))
    nav.push({ href: "/manager", label: can(actor, "analytics.view_org") ? "Departments" : "My department", icon: "team", group: "Manage", shortcut: "t" });
  if (can(actor, "users.manage")) nav.push({ href: "/people", label: "People and roles", icon: "people", group: "Manage" });
  if (can(actor, "content.author") || can(actor, "content.review")) nav.push({ href: "/studio", label: "Scenario Studio", icon: "studio", group: "Operate", shortcut: "s" });
  if (can(actor, "aiops.view")) nav.push({ href: "/ops", label: "AI operations", icon: "ops", group: "Operate", shortcut: "a" });
  nav.push({ href: "/atlas", label: "Atlas handbook", icon: "atlas", group: "Company" });

  const [{ scenarios }, ctx, look] = await Promise.all([library(actor), shellContext(actor), appearance()]);
  return (
    <Shell
      nav={nav}
      ctx={ctx}
      appearance={look}
      user={{ name: actor.name, title: actor.title, demo: actor.sessionMethod === "demo" }}
      palette={scenarios.map((s) => ({ href: `/library?open=${s.id}`, label: s.title, hint: `${VERTICAL_LABEL[s.vertical]} simulation` }))}
    >
      {children}
    </Shell>
  );
}
