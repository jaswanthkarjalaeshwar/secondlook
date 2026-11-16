import clsx from "clsx";
import type { ReactNode } from "react";

/** The product mark: two overlapping rings, the second one filled. */
export function Mark({ size = 22, onDark = false }: { size?: number; onDark?: boolean }) {
  const stroke = onDark ? "var(--rail-ink)" : "var(--ink)";
  return (
    <svg width={size * 1.5} height={size} viewBox="0 0 36 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" fill="none" stroke={stroke} strokeWidth="2.2" />
      <circle
        cx="24"
        cy="12"
        r="8.5"
        fill="var(--primary)"
        stroke={onDark ? "var(--rail)" : "var(--ground)"}
        strokeWidth="2.2"
        style={onDark ? { fill: "oklch(0.68 0.15 262)" } : undefined}
      />
    </svg>
  );
}

export function Ring({ seen, fresh, label }: { seen: boolean; fresh?: boolean; label?: string }) {
  return <span className="ring-mark" data-seen={seen} data-fresh={fresh || undefined} role="img" aria-label={label ?? (seen ? "Opened" : "Not opened")} />;
}

export function PageHeader({ title, description, actions, children }: { title: string; description?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="border-b border-line bg-surface px-6 pb-5 pt-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight tracking-[-0.01em]">{title}</h1>
          {description ? <p className="mt-1.5 max-w-[72ch] text-ink-2">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </header>
  );
}

export function Section({
  title,
  description,
  aside,
  children,
  className,
}: {
  title: string;
  description?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={clsx("mt-9 first:mt-0", className)}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold">{title}</h2>
          {description ? <p className="mt-0.5 max-w-[78ch] text-[13px] text-ink-2">{description}</p> : null}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-[10px] border border-dashed border-line-strong px-5 py-8 text-center">
      <p className="font-semibold">{title}</p>
      {children ? <p className="mx-auto mt-1 max-w-[52ch] text-[13px] text-ink-2">{children}</p> : null}
    </div>
  );
}

/** A figure with its numerator and denominator, because a bare percentage hides the sample. */
export function Stat({ label, value, basis, tone }: { label: string; value: ReactNode; basis?: ReactNode; tone?: "good" | "warn" | "bad" }) {
  return (
    <div className="min-w-0 border-l border-line pl-4 first:border-l-0 first:pl-0">
      <dt className="text-[12.5px] text-ink-2">{label}</dt>
      <dd className={clsx("num mt-1 text-[24px] font-medium leading-none", tone === "good" && "text-good", tone === "warn" && "text-warn", tone === "bad" && "text-bad")}>
        {value}
      </dd>
      {basis ? <dd className="mt-1.5 text-[12px] text-ink-3">{basis}</dd> : null}
    </div>
  );
}

export function Notice({ tone = "info", title, children }: { tone?: "info" | "warn" | "bad" | "good"; title?: string; children: ReactNode }) {
  const tones = {
    info: "border-line bg-sunken",
    warn: "border-[color-mix(in_oklch,var(--warn)_35%,var(--line))] bg-warn-soft",
    bad: "border-[color-mix(in_oklch,var(--bad)_35%,var(--line))] bg-bad-soft",
    good: "border-[color-mix(in_oklch,var(--good)_35%,var(--line))] bg-good-soft",
  };
  return (
    <div role={tone === "bad" ? "alert" : "status"} className={clsx("rounded-[8px] border px-3.5 py-2.5 text-[13px]", tones[tone])}>
      {title ? <p className="font-semibold">{title}</p> : null}
      <div className={title ? "mt-0.5 text-ink-2" : "text-ink-2"}>{children}</div>
    </div>
  );
}

export const VERTICAL_LABEL: Record<string, string> = { product: "Product", customer: "Customer Success", finance: "Finance", engineering: "Engineering" };

export function VerticalTag({ vertical }: { vertical: string }) {
  return (
    <span className="tag" data-vertical={vertical}>
      <span className="size-2 rounded-full bg-accent" aria-hidden="true" />
      {VERTICAL_LABEL[vertical] ?? vertical}
    </span>
  );
}

export const pct = (r: { n: number; d: number; pct: number | null }) => (r.pct === null ? "No data" : `${r.pct}%`);
export const basis = (r: { n: number; d: number }, noun: string) => `${r.n} of ${r.d} ${noun}`;

export function fmtDate(d: Date | string | null, withTime = false) {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}), timeZone: "UTC" });
}
