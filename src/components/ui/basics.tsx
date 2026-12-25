import clsx from "clsx";
import type { ReactNode } from "react";

/** The product mark: two overlapping rings, the second one filled. */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size * 1.5} height={size} viewBox="0 0 36 24" aria-hidden="true" className="flex-none">
      <path d="M16.24 4.63A8.5 8.5 0 1 0 16.24 19.37" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="24" cy="12" r="8.6" fill="var(--fill)" />
    </svg>
  );
}

export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("");
  return (
    <span
      className="flex flex-none items-center justify-center rounded-full bg-[linear-gradient(180deg,#8e8e96,#66666c)] font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.39 }}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

/** The AI, wherever it appears: the sphere from the landing page, so nobody mistakes it for a person. */
export function Orb({ size = 28 }: { size?: number }) {
  return <span className="orb" style={{ width: size, height: size }} aria-hidden="true" />;
}

export function Ring({ seen, fresh, label }: { seen: boolean; fresh?: boolean; label?: string }) {
  return <span className="ring-mark" data-seen={seen} data-fresh={fresh || undefined} role="img" aria-label={label ?? (seen ? "Opened" : "Not opened")} />;
}

const WIDTH = "mx-auto w-full max-w-[1120px] px-5 sm:px-8";

/** Large title, one line of context, actions on the right. */
export function PageHeader({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header className={clsx(WIDTH, "pb-2 pt-8 sm:pt-10", className)}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="title-1">{title}</h1>
          {description ? <p className="mt-2 max-w-[68ch] text-[16px] text-ink-2">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </header>
  );
}

export function PageBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={clsx(WIDTH, "pb-20 pt-6", className)}>{children}</div>;
}

export function Section({
  id,
  title,
  description,
  aside,
  children,
  className,
}: {
  id?: string;
  title: string;
  description?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={clsx("mt-12 scroll-mt-20 first:mt-0", className)}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3 self-start">
        <div>
          <h2 className="title-2">{title}</h2>
          {description ? <p className="mt-1 max-w-[74ch] text-[14px] text-ink-2">{description}</p> : null}
        </div>
        {aside}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

/** Sections side by side. Headings and panels share grid rows, so a longer description never pushes its panel out of line. */
export function Columns({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={clsx(
        "mt-12 grid gap-x-6 gap-y-12 first:mt-0 lg:grid-cols-2 [&>section]:mt-0 [&>section]:min-w-0 lg:[&>section]:row-span-2 lg:[&>section]:grid lg:[&>section]:grid-rows-subgrid lg:[&>section]:gap-y-0",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="panel px-6 py-12 text-center">
      <p className="title-3">{title}</p>
      {children ? <p className="mx-auto mt-1.5 max-w-[52ch] text-[14px] text-ink-2">{children}</p> : null}
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}

/** A row of figures. Each is its own tile, so it reflows cleanly at any width. */
export function Stats({ children, className }: { children: ReactNode; className?: string }) {
  return <dl className={clsx("grid grid-cols-2 gap-3 md:grid-cols-[repeat(auto-fit,minmax(160px,1fr))]", className)}>{children}</dl>;
}

/** A figure with its numerator and denominator, because a bare percentage hides the sample. */
export function Stat({ label, value, basis, tone }: { label: string; value: ReactNode; basis?: ReactNode; tone?: "good" | "warn" | "bad" }) {
  return (
    <div className="panel min-w-0 px-5 py-4">
      <dt className="text-[13px] font-medium text-ink-2">{label}</dt>
      <dd
        className={clsx(
          "num mt-1.5 break-words font-display text-[28px] font-semibold leading-tight tracking-[-0.024em]",
          tone === "good" && "text-good",
          tone === "warn" && "text-warn",
          tone === "bad" && "text-bad",
        )}
      >
        {value}
      </dd>
      {basis ? <dd className="mt-1 text-[12.5px] leading-snug text-ink-3">{basis}</dd> : null}
    </div>
  );
}

export function Notice({ tone = "info", title, children }: { tone?: "info" | "warn" | "bad" | "good"; title?: string; children: ReactNode }) {
  const tones = { info: "bg-sunken", warn: "bg-warn-soft", bad: "bg-bad-soft", good: "bg-good-soft" };
  const heads = { info: "", warn: "text-warn", bad: "text-bad", good: "text-good" };
  return (
    <div role={tone === "bad" ? "alert" : "status"} className={clsx("rounded-[14px] px-4 py-3 text-[14px]", tones[tone])}>
      {title ? <p className={clsx("font-semibold", heads[tone])}>{title}</p> : null}
      <div className={title ? "mt-0.5 text-ink-2" : "text-ink-2"}>{children}</div>
    </div>
  );
}

/** A labeled control with its hint, so every form in the product reads the same way. */
export function Field({ id, label, hint, children, className }: { id: string; label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-semibold">
        {label}
      </label>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-[12.5px] text-ink-3">
          {hint}
        </p>
      ) : null}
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
