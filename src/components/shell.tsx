"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import clsx from "clsx";
import { Command } from "cmdk";
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  ChevronDown,
  CircleHelp,
  Home,
  LayoutGrid,
  LogOut,
  Menu as MenuIcon,
  PenLine,
  Play,
  Search,
  TrendingUp,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { signOut } from "@/app/actions";
import type { ShellContext } from "@/server/learner/shell";
import { Mark } from "./ui/basics";

export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; group: "Work" | "Manage" | "Operate" | "Company"; shortcut?: string };
export type PaletteItem = { href: string; label: string; hint: string };

const ICONS = {
  home: Home,
  workspace: LayoutGrid,
  library: BookOpen,
  progress: TrendingUp,
  team: Users,
  org: Building2,
  studio: PenLine,
  ops: Activity,
  people: BarChart3,
  atlas: Building2,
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
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[oklch(0.24_0.035_258/0.35)]" />
        <Dialog.Content
          className="fixed left-1/2 top-[18vh] z-50 w-[min(560px,calc(100vw-32px))] -translate-x-1/2 overflow-hidden rounded-[10px] border border-line bg-surface shadow-float"
          aria-describedby={undefined}
        >
          <Dialog.Title className="sr-only">Search and go to</Dialog.Title>
          <Command label="Search">
            <div className="flex items-center gap-2 border-b border-line px-3.5">
              <Search size={16} className="text-ink-3" aria-hidden="true" />
              <Command.Input autoFocus placeholder="Search pages and simulations" className="h-11 w-full bg-transparent text-[14px] outline-none placeholder:text-ink-3" />
            </div>
            <Command.List className="max-h-[46vh] overflow-y-auto p-1.5">
              <Command.Empty className="px-3 py-6 text-center text-[13px] text-ink-2">Nothing matches that. Try a page name or a simulation title.</Command.Empty>
              {items.map((it) => (
                <Command.Item
                  key={it.href + it.label}
                  value={`${it.label} ${it.hint}`}
                  onSelect={() => {
                    setOpen(false);
                    router.push(it.href);
                  }}
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-[6px] px-3 py-2 text-[13.5px] data-[selected=true]:bg-primary-soft"
                >
                  <span>{it.label}</span>
                  <span className="text-[12px] text-ink-3">{it.hint}</span>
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
          <div key={g} className="mt-4 first:mt-1">
            <p className="px-2 pb-1.5 text-[11.5px] font-semibold text-rail-ink-2">{g}</p>
            <ul>
              {items.map((n) => {
                const Icon = ICONS[n.icon];
                const active = pathname === n.href || pathname.startsWith(n.href + "/");
                return (
                  <li key={n.href}>
                    <Link
                      href={n.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={clsx(
                        "flex h-9 items-center gap-2.5 rounded-[6px] px-2 text-[13.5px] transition-colors",
                        active ? "bg-rail-2 font-semibold text-white" : "text-rail-ink-2 hover:bg-rail-2 hover:text-rail-ink",
                      )}
                    >
                      <Icon size={16} aria-hidden="true" />
                      {n.label}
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

const menuItem = "flex cursor-pointer items-center gap-2 rounded-[6px] px-2.5 py-2 text-[13.5px] outline-none data-[highlighted]:bg-primary-soft";
const menuPanel = "z-50 rounded-[10px] border border-line bg-surface p-1.5 shadow-float";

export function Shell({
  nav,
  palette,
  user,
  ctx,
  children,
}: {
  nav: NavItem[];
  palette: PaletteItem[];
  user: { name: string; title: string; demo: boolean };
  ctx: ShellContext;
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
  const initials = user.name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("");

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

  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-[6px] focus:bg-surface focus:px-3 focus:py-2 focus:shadow-float"
      >
        Skip to content
      </a>

      <nav aria-label="Main" className="sticky top-0 hidden h-dvh w-[232px] flex-none flex-col bg-rail text-rail-ink lg:flex">
        <Link href={nav[0]?.href ?? "/library"} className="flex items-center gap-2.5 px-5 pb-4 pt-5">
          <Mark onDark />
          <span className="text-[16px] font-semibold tracking-[-0.01em]">SecondLook</span>
        </Link>
        <div className="flex-1 overflow-y-auto px-3 pb-4">
          <NavList nav={nav} pathname={pathname} />
        </div>
        <div className="border-t border-rail-2 px-5 py-3.5 text-[12px] text-rail-ink-2">
          <p className="font-semibold text-rail-ink">{ctx.orgName}</p>
          <p>{ctx.synthetic ? "Synthetic demo organization" : "Organization"}</p>
        </div>
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 flex-none items-center gap-2 border-b border-line bg-surface px-3 sm:px-5">
          <button type="button" className="btn btn-quiet !h-9 !w-9 !p-0 lg:hidden" aria-label="Open navigation" onClick={() => setDrawer(true)}>
            <MenuIcon size={18} aria-hidden="true" />
          </button>
          <div className="hidden min-w-0 sm:block">
            <p className="truncate text-[13.5px] font-semibold leading-tight">{ctx.department ?? ctx.orgName}</p>
            <p className="truncate text-[12px] leading-tight text-ink-2">{ctx.roleNames.join(", ") || "Member"}</p>
          </div>

          <button
            type="button"
            onClick={() => setOpen(true)}
            className="ml-auto flex h-9 min-w-0 items-center gap-2 rounded-[6px] border border-line-strong bg-ground px-3 text-[13px] text-ink-2 hover:border-ink-3 sm:ml-4 sm:w-[260px]"
          >
            <Search size={14} aria-hidden="true" />
            <span className="truncate">Search pages and simulations</span>
            <kbd className="num ml-auto hidden text-[11px] text-ink-3 sm:inline">Ctrl K</kbd>
          </button>

          <div className="flex items-center gap-1 sm:ml-auto">
            {ctx.activeRun ? (
              <Link href={`/run/${ctx.activeRun.id}`} className="btn btn-secondary btn-sm hidden max-w-[260px] md:inline-flex" title={`Return to ${ctx.activeRun.title}`}>
                <Play size={13} aria-hidden="true" />
                <span className="truncate">
                  {ctx.activeRun.status === "paused" ? "Paused" : "In session"}: {ctx.activeRun.title}
                </span>
              </Link>
            ) : (
              <span className="hidden px-2 text-[12.5px] text-ink-3 md:inline">No session open</span>
            )}

            {ctx.progress ? (
              <Link
                href="/progress"
                className="hidden items-center gap-2 rounded-[6px] px-2 py-1 hover:bg-sunken xl:flex"
                aria-label={`Assigned work: ${ctx.progress.done} of ${ctx.progress.total} completed`}
              >
                <span className="text-[12px] text-ink-2">Assigned</span>
                <span className="block h-1.5 w-16 overflow-hidden rounded-full bg-sunken">
                  <span className="block h-full rounded-full bg-good" style={{ width: `${(ctx.progress.done / ctx.progress.total) * 100}%` }} />
                </span>
                <span className="num text-[12px]">
                  {ctx.progress.done}/{ctx.progress.total}
                </span>
              </Link>
            ) : null}

            <button type="button" className="btn btn-quiet !h-9 !w-9 !p-0" aria-label="Help and keyboard shortcuts" onClick={() => setHelp(true)}>
              <CircleHelp size={18} aria-hidden="true" />
            </button>

            <Menu.Root onOpenChange={(o) => !o && markSeen(ctx.notifications.map((n) => n.id))}>
              <Menu.Trigger className="btn btn-quiet relative !h-9 !w-9 !p-0" aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}>
                <Bell size={18} aria-hidden="true" />
                {unread ? <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-primary ring-2 ring-surface" aria-hidden="true" /> : null}
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content align="end" sideOffset={6} className={clsx(menuPanel, "w-[min(380px,calc(100vw-24px))]")}>
                  <Menu.Label className="px-2.5 pb-1 pt-1.5 text-[12px] font-semibold text-ink-2">Waiting for you</Menu.Label>
                  {ctx.notifications.length === 0 ? (
                    <p className="px-2.5 pb-3 pt-1 text-[13px] text-ink-2">Nothing is waiting. Assigned simulations, open sessions and review requests appear here.</p>
                  ) : (
                    ctx.notifications.map((n) => (
                      <Menu.Item key={n.id} asChild>
                        <Link href={n.href} className={clsx(menuItem, "!items-start")}>
                          <span className={clsx("mt-1.5 size-2 flex-none rounded-full", seen.has(n.id) ? "bg-line-strong" : "bg-primary")} aria-hidden="true" />
                          <span className="min-w-0">
                            <span className="block text-[11.5px] text-ink-3">{KIND_WORD[n.kind]}</span>
                            <span className="block font-semibold leading-snug">{n.title.replace(/^[^:]+: /, "")}</span>
                            <span className="block text-[12.5px] text-ink-2">{n.detail}</span>
                          </span>
                        </Link>
                      </Menu.Item>
                    ))
                  )}
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>

            <Menu.Root>
              <Menu.Trigger className="flex h-9 items-center gap-2 rounded-[6px] pl-1 pr-1.5 hover:bg-sunken" aria-label={`Account menu for ${user.name}`}>
                <span className="flex size-7 items-center justify-center rounded-full bg-rail text-[11.5px] font-semibold text-white" aria-hidden="true">
                  {initials}
                </span>
                <span className="hidden max-w-[140px] truncate text-[13px] font-semibold md:inline">{user.name}</span>
                <ChevronDown size={14} className="text-ink-3" aria-hidden="true" />
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Content align="end" sideOffset={6} className={clsx(menuPanel, "w-[280px]")}>
                  <div className="px-2.5 pb-2 pt-1.5">
                    <p className="font-semibold">{user.name}</p>
                    <p className="text-[12.5px] text-ink-2">{user.title}</p>
                    <p className="mt-1 text-[12.5px] text-ink-2">
                      {ctx.department ? `${ctx.department} · ` : ""}
                      {ctx.orgName}
                    </p>
                    <p className="mt-2 flex flex-wrap gap-1">
                      {ctx.roleNames.map((r) => (
                        <span key={r} className="tag">
                          {r}
                        </span>
                      ))}
                    </p>
                    {ctx.synthetic ? <p className="mt-2 text-[12px] font-semibold text-warn">Synthetic demo account</p> : null}
                    {user.demo ? <p className="text-[12px] text-ink-3">Signed in through local demo access</p> : null}
                  </div>
                  <Menu.Separator className="my-1 h-px bg-line" />
                  {nav.some((n) => n.href === "/progress") ? (
                    <Menu.Item asChild>
                      <Link href="/progress" className={menuItem}>
                        <TrendingUp size={15} aria-hidden="true" />
                        My progress and data
                      </Link>
                    </Menu.Item>
                  ) : null}
                  <Menu.Item asChild>
                    <Link href="/atlas" className={menuItem}>
                      <Building2 size={15} aria-hidden="true" />
                      Atlas handbook
                    </Link>
                  </Menu.Item>
                  <Menu.Item className={menuItem} onSelect={() => setHelp(true)}>
                    <CircleHelp size={15} aria-hidden="true" />
                    Help and shortcuts
                  </Menu.Item>
                  <Menu.Separator className="my-1 h-px bg-line" />
                  <Menu.Item className={menuItem} onSelect={() => void signOut()}>
                    <LogOut size={15} aria-hidden="true" />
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
          <Dialog.Overlay className="fixed inset-0 z-40 bg-[oklch(0.24_0.035_258/0.35)] lg:hidden" />
          <Dialog.Content className="fixed inset-y-0 left-0 z-50 flex w-[272px] flex-col bg-rail text-rail-ink lg:hidden" aria-describedby={undefined}>
            <Dialog.Title className="flex items-center gap-2.5 px-5 pb-3 pt-5 text-[16px] font-semibold">
              <Mark onDark />
              SecondLook
            </Dialog.Title>
            <div className="flex-1 overflow-y-auto px-3 pb-4">
              <NavList nav={nav} pathname={pathname} onNavigate={() => setDrawer(false)} />
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Palette
        open={open}
        setOpen={setOpen}
        items={[...nav.map((n) => ({ href: n.href, label: n.label, hint: "Page" })), ...palette, { href: "/", label: "About SecondLook", hint: "Page" }]}
      />

      <Dialog.Root open={help} onOpenChange={setHelp}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-[oklch(0.24_0.035_258/0.35)]" />
          <Dialog.Content
            className="fixed left-1/2 top-[12vh] z-50 max-h-[76vh] w-[min(520px,calc(100vw-32px))] -translate-x-1/2 overflow-y-auto rounded-[10px] border border-line bg-surface p-5 shadow-float"
            aria-describedby={undefined}
          >
            <Dialog.Title className="text-[17px] font-semibold">How SecondLook works</Dialog.Title>
            <ul className="mt-3 space-y-2 text-[13.5px] text-ink-2">
              <li>
                <strong className="text-ink">A hollow ring</strong> marks a document you have not opened. It fills when you open it.
              </li>
              <li>
                <strong className="text-ink">Opening, asking and acting are recorded.</strong> They form the timeline you replay afterwards.
              </li>
              <li>
                <strong className="text-ink">The AI coworker can be wrong, right, or partly right.</strong> Following good advice counts for as much as stopping bad advice.
              </li>
              <li>
                <strong className="text-ink">Nothing about scoring is shown until you submit your decision.</strong>
              </li>
            </ul>
            <h3 className="mt-5 text-[14px] font-semibold">Keyboard shortcuts</h3>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-[13.5px]">
              <dt>
                <kbd className="num">Ctrl/Cmd K</kbd>
              </dt>
              <dd>Search pages and simulations</dd>
              {nav
                .filter((n) => n.shortcut)
                .map((n) => (
                  <div key={n.href} className="contents">
                    <dt>
                      <kbd className="num">g {n.shortcut}</kbd>
                    </dt>
                    <dd>Go to {n.label}</dd>
                  </div>
                ))}
              <dt>
                <kbd className="num">[ ]</kbd>
              </dt>
              <dd>Previous and next document in a simulation</dd>
              <dt>
                <kbd className="num">?</kbd>
              </dt>
              <dd>Open this help</dd>
            </dl>
            <Dialog.Close className="btn btn-secondary mt-5">Close</Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
