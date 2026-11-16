"use client";

import { Command } from "cmdk";
import * as Dialog from "@radix-ui/react-dialog";
import clsx from "clsx";
import { Activity, BarChart3, BookOpen, Building2, Home, LayoutGrid, LogOut, PenLine, Search, TrendingUp, Users } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { signOut } from "@/app/actions";
import { Mark } from "./ui/basics";

export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; group: "Work" | "Manage" | "Operate"; shortcut?: string };
export type PaletteItem = { href: string; label: string; hint: string };

const ICONS = { home: Home, workspace: LayoutGrid, library: BookOpen, progress: TrendingUp, team: Users, org: Building2, studio: PenLine, ops: Activity, people: BarChart3 };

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
          <Dialog.Title className="sr-only">Go to</Dialog.Title>
          <Command label="Command palette">
            <div className="flex items-center gap-2 border-b border-line px-3.5">
              <Search size={16} className="text-ink-3" aria-hidden="true" />
              <Command.Input autoFocus placeholder="Go to a page or a simulation" className="h-11 w-full bg-transparent text-[14px] outline-none placeholder:text-ink-3" />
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

export function Shell({
  nav,
  palette,
  user,
  orgName,
  children,
}: {
  nav: NavItem[];
  palette: PaletteItem[];
  user: { name: string; title: string; demo: boolean; synthetic: boolean };
  orgName: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const pendingG = useRef(0);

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

  const groups = ["Work", "Manage", "Operate"] as const;
  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-[6px] focus:bg-surface focus:px-3 focus:py-2 focus:shadow-float"
      >
        Skip to content
      </a>
      <nav aria-label="Main" className="sticky top-0 hidden h-dvh w-[232px] flex-none flex-col bg-rail text-rail-ink md:flex">
        <Link href="/home" className="flex items-center gap-2.5 px-5 pb-4 pt-5">
          <Mark onDark />
          <span className="text-[16px] font-semibold tracking-[-0.01em]">SecondLook</span>
        </Link>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mx-3 mb-3 flex h-9 items-center justify-between rounded-[6px] bg-rail-2 px-3 text-[13px] text-rail-ink-2 hover:text-rail-ink"
        >
          <span className="flex items-center gap-2">
            <Search size={14} aria-hidden="true" />
            Go to
          </span>
          <kbd className="num text-[11px]">Ctrl K</kbd>
        </button>
        <div className="flex-1 overflow-y-auto px-3 pb-4">
          {groups.map((g) => {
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
        </div>
        <div className="border-t border-rail-2 px-4 py-3.5">
          <p className="truncate text-[13.5px] font-semibold">{user.name}</p>
          <p className="truncate text-[12px] text-rail-ink-2">
            {user.title} · {orgName}
          </p>
          {user.synthetic ? <p className="mt-2 inline-block rounded-full bg-rail-2 px-2 py-0.5 text-[11.5px] font-semibold text-rail-ink">Synthetic demo account</p> : null}
          {user.demo ? <p className="mt-1.5 text-[11.5px] text-rail-ink-2">Signed in through local demo access</p> : null}
          <form action={signOut} className="mt-2.5">
            <button type="submit" className="flex items-center gap-2 text-[13px] text-rail-ink-2 hover:text-white">
              <LogOut size={14} aria-hidden="true" />
              Sign out
            </button>
          </form>
        </div>
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-2 bg-rail px-4 py-2.5 text-rail-ink md:hidden">
          <Link href="/home" className="flex items-center gap-2">
            <Mark onDark size={18} />
            <span className="font-semibold">SecondLook</span>
          </Link>
          <button type="button" onClick={() => setOpen(true)} className="flex h-8 items-center gap-2 rounded-[6px] bg-rail-2 px-3 text-[13px]">
            <Search size={14} aria-hidden="true" />
            Menu
          </button>
        </div>
        <main id="main" className="min-w-0 flex-1">
          {children}
        </main>
      </div>

      <Palette
        open={open}
        setOpen={setOpen}
        items={[...nav.map((n) => ({ href: n.href, label: n.label, hint: "Page" })), ...palette, { href: "/", label: "About SecondLook", hint: "Page" }]}
      />
      <Dialog.Root open={help} onOpenChange={setHelp}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-[oklch(0.24_0.035_258/0.35)]" />
          <Dialog.Content
            className="fixed left-1/2 top-[20vh] z-50 w-[min(440px,calc(100vw-32px))] -translate-x-1/2 rounded-[10px] border border-line bg-surface p-5 shadow-float"
            aria-describedby={undefined}
          >
            <Dialog.Title className="text-[16px] font-semibold">Keyboard shortcuts</Dialog.Title>
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-[13.5px]">
              <dt>
                <kbd className="num">Ctrl/Cmd K</kbd>
              </dt>
              <dd>Open the command palette</dd>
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
              <dd>Show this list</dd>
            </dl>
            <Dialog.Close className="btn btn-secondary mt-5">Close</Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
