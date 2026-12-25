"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import clsx from "clsx";
import { Command } from "cmdk";
import {
  Activity,
  Bell,
  BookOpen,
  Building2,
  ChartNoAxesColumn,
  CircleHelp,
  House,
  Layers,
  Library,
  LogOut,
  Menu as MenuIcon,
  PenLine,
  Play,
  Search,
  Settings,
  TextQuote,
  TrendingUp,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { signOut } from "@/app/actions";
import type { Appearance } from "@/server/appearance";
import type { ShellContext } from "@/server/learner/shell";
import { AppearancePicker } from "./ui/appearance";
import { Avatar, Mark } from "./ui/basics";
import { Bar } from "./ui/charts";

export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; group: "Work" | "Manage" | "Operate" | "Company"; shortcut?: string };
export type PaletteItem = { href: string; label: string; hint: string };

const ICONS = {
  home: House,
  workspace: Layers,
  library: Library,
  prompts: TextQuote,
  progress: TrendingUp,
  team: ChartNoAxesColumn,
  org: Building2,
  studio: PenLine,
  ops: Activity,
  people: Users,
  atlas: BookOpen,
};
const KIND_WORD = { assignment: "Assigned", session: "Session", review: "Review", result: "Result" };
const SEEN_KEY = "secondlook.seen-notifications";

function subscribeSeen(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener("secondlook:seen", cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener("secondlook:seen", cb);
  };
}
function readSeen() {
  try {
    return localStorage.getItem(SEEN_KEY) ?? "";
  } catch {
    return "";
  }
}

/** Which notification ids this browser has already shown. A per-viewer convenience, not shared state. */
function useSeen(): [Set<string>, (ids: string[]) => void] {
  const raw = useSyncExternalStore(subscribeSeen, readSeen, () => "");
  const seen = new Set(raw ? raw.split(",") : []);
  const mark = (ids: string[]) => {
    try {
      localStorage.setItem(SEEN_KEY, [...new Set([...seen, ...ids])].slice(-200).join(","));
      window.dispatchEvent(new Event("secondlook:seen"));
    } catch {
      /* Storage unavailable: the unread dot simply stays. */
    }
  };
  return [seen, mark];
}

function Palette({ open, setOpen, items }: { open: boolean; setOpen: (v: boolean) => void; items: PaletteItem[] }) {
  const router = useRouter();
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="scrim" />
        <Dialog.Content className="sheet top-[14vh] w-[min(600px,calc(100vw-32px))] !overflow-hidden" aria-describedby={undefined}>
          <Dialog.Title className="sr-only">Search and go to</Dialog.Title>
          <Command label="Search">
            <div className="flex items-center gap-3 border-b border-line px-5">
              <Search size={18} className="text-ink-3" aria-hidden="true" />
              <Command.Input autoFocus placeholder="Search pages and simulations" className="h-14 w-full bg-transparent text-[17px] outline-none placeholder:text-ink-3" />
            </div>
            <Command.List className="max-h-[46vh] overflow-y-auto p-2">
              <Command.Empty className="px-3 py-8 text-center text-[14px] text-ink-2">Nothing matches that. Try a page name or a simulation title.</Command.Empty>
              {items.map((it) => (
                <Command.Item
                  key={it.href + it.label}
                  value={`${it.label} ${it.hint}`}
                  onSelect={() => {
                    setOpen(false);
                    router.push(it.href);
                  }}
                  className="menu-item justify-between !px-3 !py-2.5"
                >
                  <span>{it.label}</span>
                  <span className="text-[13px] text-ink-3">{it.hint}</span>
                </Command.Item>
              ))}
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function NavList({ nav, pathname, onNavigate }: { nav: NavItem[]; pathname: string; onNavigate?: () => void }) {
  return (
    <>
      {(["Work", "Manage", "Operate", "Company"] as const).map((g) => {
        const items = nav.filter((n) => n.group === g);
        if (!items.length) return null;
        return (
          <div key={g} className="mt-6 first:mt-0">
            <p className="px-3 pb-1.5 text-[12px] font-semibold text-ink-3">{g}</p>
            <ul className="space-y-0.5">
              {items.map((n) => {
                const Icon = ICONS[n.icon];
                const active = pathname === n.href || pathname.startsWith(n.href + "/");
                return (
                  <li key={n.href}>
                    <Link
                      href={n.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={clsx("flex h-9 items-center gap-3 rounded-[10px] px-3 text-[14.5px] transition-colors", active ? "bg-control font-semibold" : "hover:bg-control")}
                    >
                      <Icon size={17} strokeWidth={active ? 2.2 : 1.8} className="flex-none text-primary" aria-hidden="true" />
                      <span className="truncate">{n.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </>
  );
}

export function Shell({
  nav,
  palette,
  user,
  ctx,
  appearance,
  children,
}: {
  nav: NavItem[];
  palette: PaletteItem[];
  user: { name: string; title: string; demo: boolean };
  ctx: ShellContext;
  appearance: Appearance;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [seen, markSeen] = useSeen();
  const pendingG = useRef(0);
  const unread = ctx.notifications.filter((n) => !seen.has(n.id)).length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName));
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "?") return setHelp(true);
      if (e.key === "g") return void (pendingG.current = Date.now());
      if (Date.now() - pendingG.current < 900) {
        const target = nav.find((n) => n.shortcut === e.key.toLowerCase());
        pendingG.current = 0;
        if (target) router.push(target.href);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [nav, router]);

  const org = (
    <div className="px-6 py-4 text-[12.5px] text-ink-3">
      <p className="font-semibold text-ink-2">{ctx.orgName}</p>
      <p>{ctx.synthetic ? "Synthetic demo organization" : "Organization"}</p>
    </div>
  );

  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-full focus:bg-fill focus:px-4 focus:py-2 focus:text-white"
      >
        Skip to content
      </a>

      <nav aria-label="Main" className="material-side sticky top-0 hidden h-dvh w-[256px] flex-none flex-col border-r border-line lg:flex">
        <Link href={nav[0]?.href ?? "/library"} className="mx-3 mb-4 mt-4 flex h-10 items-center gap-2.5 rounded-[10px] px-3">
          <Mark size={18} />
          <span className="text-[17px] font-semibold tracking-[-0.02em]">SecondLook</span>
        </Link>
        <div className="flex-1 overflow-y-auto px-3 pb-4">
          <NavList nav={nav} pathname={pathname} />
        </div>
        {org}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="material sticky top-0 z-30 flex h-[60px] flex-none items-center gap-2 border-b border-line px-3 sm:px-6">
          <button type="button" className="btn btn-quiet btn-icon lg:hidden" aria-label="Open navigation" onClick={() => setDrawer(true)}>
            <MenuIcon size={19} aria-hidden="true" />
          </button>
          <div className="hidden min-w-0 sm:block">
            <p className="truncate text-[14px] font-semibold leading-tight">{ctx.department ?? ctx.orgName}</p>
            <p className="truncate text-[12.5px] leading-tight text-ink-3">{ctx.roleNames.join(", ") || "Member"}</p>
          </div>

          <button
            type="button"
            onClick={() => setOpen(true)}
            className="mx-auto flex h-9 min-w-0 flex-1 items-center gap-2 rounded-[10px] bg-control px-3 text-[14px] text-ink-2 transition-colors hover:bg-control-hover sm:max-w-[340px]"
          >
            <Search size={15} className="flex-none" aria-hidden="true" />
            <span className="truncate">Search pages and simulations</span>
            <kbd className="num ml-auto hidden flex-none text-[12px] text-ink-3 md:inline">Ctrl K</kbd>
          </button>

          <div className="flex items-center gap-1">
            {ctx.activeRun ? (
              <Link
                href={`/run/${ctx.activeRun.id}`}
                className="btn btn-sm mr-1 hidden max-w-[240px] bg-primary-soft text-primary-hover md:inline-flex"
                title={`Return to ${ctx.activeRun.title}`}
              >
                <Play size={12} className="flex-none fill-current" aria-hidden="true" />
                <span className="truncate">
                  {ctx.activeRun.status === "paused" ? "Paused" : "In session"}: {ctx.activeRun.title}
                </span>
              </Link>
            ) : null}

            {ctx.progress ? (
              <Link
                href="/progress"
                className="mr-1 hidden items-center gap-2 rounded-full px-3 py-1.5 hover:bg-control xl:flex"
                aria-label={`Assigned work: ${ctx.progress.done} of ${ctx.progress.total} completed`}
              >
                <span className="text-[13px] text-ink-2">Assigned</span>
                <Bar n={ctx.progress.done} d={ctx.progress.total} colour="var(--good)" className="w-14" />
                <span className="num text-[13px]">
                  {ctx.progress.done}/{ctx.progress.total}
                </span>
              </Link>
            ) : null}

            <button type="button" className="btn btn-quiet btn-icon hidden sm:inline-flex" aria-label="Help and keyboard shortcuts" onClick={() => setHelp(true)}>
              <CircleHelp size={19} strokeWidth={1.8} aria-hidden="true" />
            </button>

            <Menu.Root onOpenChange={(o) => !o && markSeen(ctx.notifications.map((n) => n.id))}>
              <Menu.Trigger className="btn btn-quiet btn-icon relative" aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}>
                <Bell size={19} strokeWidth={1.8} aria-hidden="true" />
                {unread ? <span className="absolute right-2 top-2 size-2 rounded-full bg-bad" aria-hidden="true" /> : null}
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content align="end" sideOffset={8} collisionPadding={12} className="menu-panel w-[min(380px,calc(100vw-24px))]">
                  <Menu.Label className="px-2.5 pb-1.5 pt-2 text-[15px] font-semibold">Waiting for you</Menu.Label>
                  {ctx.notifications.length === 0 ? (
                    <p className="px-2.5 pb-3 pt-1 text-[14px] text-ink-2">Nothing is waiting. Assigned simulations, open sessions and review requests appear here.</p>
                  ) : (
                    ctx.notifications.map((n) => (
                      <Menu.Item key={n.id} asChild>
                        <Link href={n.href} className="menu-item !items-start">
                          <span className={clsx("mt-1.5 size-2 flex-none rounded-full", seen.has(n.id) ? "bg-line-strong" : "bg-fill")} aria-hidden="true" />
                          <span className="min-w-0">
                            <span className="block text-[12px] text-ink-3">{KIND_WORD[n.kind]}</span>
                            <span className="block font-semibold leading-snug">{n.title.replace(/^[^:]+: /, "")}</span>
                            <span className="block text-[13px] text-ink-2">{n.detail}</span>
                          </span>
                        </Link>
                      </Menu.Item>
                    ))
                  )}
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>

            <Menu.Root>
              <Menu.Trigger className="ml-1 flex size-9 items-center justify-center rounded-full hover:bg-control" aria-label={`Account menu for ${user.name}`}>
                <Avatar name={user.name} size={30} />
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content align="end" sideOffset={8} collisionPadding={12} className="menu-panel w-[300px]">
                  <div className="flex gap-3 px-2.5 pb-3 pt-2.5">
                    <Avatar name={user.name} size={42} />
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold leading-tight">{user.name}</p>
                      <p className="mt-0.5 text-[13px] leading-snug text-ink-2">{user.title}</p>
                      <p className="text-[13px] leading-snug text-ink-3">
                        {ctx.department ? `${ctx.department}, ` : ""}
                        {ctx.orgName}
                      </p>
                      <p className="mt-2 flex flex-wrap gap-1">
                        {ctx.roleNames.map((r) => (
                          <span key={r} className="tag">
                            {r}
                          </span>
                        ))}
                      </p>
                      {ctx.synthetic ? <p className="mt-2 text-[12.5px] font-semibold text-warn">Synthetic demo account</p> : null}
                      {user.demo ? <p className="text-[12.5px] text-ink-3">Signed in through local demo access</p> : null}
                    </div>
                  </div>
                  <div className="px-1 pb-1.5" onKeyDown={(e) => e.key !== "Escape" && e.key !== "Tab" && e.stopPropagation()}>
                    <AppearancePicker initial={appearance} compact />
                  </div>
                  <Menu.Separator className="mx-2.5 my-1 h-px bg-line" />
                  <Menu.Item asChild>
                    <Link href="/settings" className="menu-item">
                      <Settings size={16} strokeWidth={1.8} aria-hidden="true" />
                      Settings
                    </Link>
                  </Menu.Item>
                  {nav.some((n) => n.href === "/progress") ? (
                    <Menu.Item asChild>
                      <Link href="/progress" className="menu-item">
                        <TrendingUp size={16} strokeWidth={1.8} aria-hidden="true" />
                        My progress and data
                      </Link>
                    </Menu.Item>
                  ) : null}
                  <Menu.Item asChild>
                    <Link href="/atlas" className="menu-item">
                      <BookOpen size={16} strokeWidth={1.8} aria-hidden="true" />
                      Atlas handbook
                    </Link>
                  </Menu.Item>
                  <Menu.Item className="menu-item" onSelect={() => setHelp(true)}>
                    <CircleHelp size={16} strokeWidth={1.8} aria-hidden="true" />
                    Help and shortcuts
                  </Menu.Item>
                  <Menu.Separator className="mx-2.5 my-1 h-px bg-line" />
                  <Menu.Item className="menu-item" onSelect={() => void signOut()}>
                    <LogOut size={16} strokeWidth={1.8} aria-hidden="true" />
                    Sign out
                  </Menu.Item>
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
          </div>
        </header>

        <main id="main" className="min-w-0 flex-1">
          {children}
        </main>
      </div>

      <Dialog.Root open={drawer} onOpenChange={setDrawer}>
        <Dialog.Portal>
          <Dialog.Overlay className="scrim lg:hidden" />
          <Dialog.Content className="slide-in fixed inset-y-0 left-0 z-[55] flex w-[288px] flex-col bg-ground shadow-float lg:hidden" aria-describedby={undefined}>
            <Dialog.Title className="flex items-center gap-2.5 px-6 pb-4 pt-6 text-[17px] font-semibold tracking-[-0.02em]">
              <Mark size={18} />
              SecondLook
            </Dialog.Title>
            <div className="flex-1 overflow-y-auto px-3 pb-4">
              <NavList nav={nav} pathname={pathname} onNavigate={() => setDrawer(false)} />
            </div>
            {org}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Palette
        open={open}
        setOpen={setOpen}
        items={[
          ...nav.map((n) => ({ href: n.href, label: n.label, hint: "Page" })),
          { href: "/settings", label: "Settings", hint: "Page" },
          ...palette,
          { href: "/", label: "About SecondLook", hint: "Page" },
        ]}
      />

      <Dialog.Root open={help} onOpenChange={setHelp}>
        <Dialog.Portal>
          <Dialog.Overlay className="scrim" />
          <Dialog.Content className="sheet top-[9vh] max-h-[82vh] w-[min(540px,calc(100vw-32px))] p-7" aria-describedby={undefined}>
            <Dialog.Title className="title-2">How SecondLook works</Dialog.Title>
            <ul className="mt-4 space-y-3 text-[14.5px] text-ink-2">
              <li>
                <strong className="font-semibold text-ink">A hollow ring</strong> marks a document you have not opened. It fills when you open it.
              </li>
              <li>
                <strong className="font-semibold text-ink">Opening, asking and acting are recorded.</strong> They form the timeline you replay afterwards.
              </li>
              <li>
                <strong className="font-semibold text-ink">The AI coworker can be wrong, right, or partly right.</strong> Following good advice counts for as much as stopping bad
                advice.
              </li>
              <li>
                <strong className="font-semibold text-ink">Nothing about scoring is shown until you submit your decision.</strong>
              </li>
            </ul>
            <h3 className="title-3 mt-7">Keyboard shortcuts</h3>
            <dl className="rows mt-3 text-[14px] [--row-inset:0px]">
              {[
                ["Search pages and simulations", ["Ctrl/Cmd", "K"]],
                ...nav.filter((n) => n.shortcut).map((n) => [`Go to ${n.label}`, ["g", n.shortcut!]]),
                ["Previous and next document in a simulation", ["[", "]"]],
                ["Open this help", ["?"]],
              ].map(([what, keys]) => (
                <div key={what as string} className="flex items-center justify-between gap-4 py-2">
                  <dt>{what}</dt>
                  <dd className="flex flex-none gap-1">
                    {(keys as string[]).map((k) => (
                      <kbd key={k} className="kbd">
                        {k}
                      </kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
            <Dialog.Close className="btn btn-primary mt-6 w-full">Done</Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
