"use client";

import { useRouter } from "next/navigation";
import { useTransition, type ReactNode } from "react";

/** A filter form that applies itself. The choice lives in the address, so a filtered view can be shared. */
export function AutoForm({ action, children, className }: { action: string; children: ReactNode; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (form: HTMLFormElement) => {
    const q = new URLSearchParams();
    for (const [k, v] of new FormData(form)) if (typeof v === "string" && v) q.set(k, v);
    start(() => router.replace(`${action}${q.size ? `?${q}` : ""}`, { scroll: false }));
  };
  return (
    <form
      action={action}
      aria-busy={pending}
      className={className}
      onChange={(e) => e.target instanceof HTMLElement && !(e.target instanceof HTMLInputElement && e.target.type === "search") && go(e.currentTarget)}
      onSubmit={(e) => {
        e.preventDefault();
        go(e.currentTarget);
      }}
    >
      {children}
    </form>
  );
}

/** A segmented choice that submits with the surrounding form. */
export function SegmentedRadio({ name, legend, options, value }: { name: string; legend: string; options: [value: string, label: string][]; value: string }) {
  return (
    <fieldset className="min-w-0 max-w-full">
      <legend className="sr-only">{legend}</legend>
      <div className="segmented">
        {options.map(([v, label]) => (
          <label key={v} className="segment">
            <input type="radio" name={name} value={v} defaultChecked={v === value} className="sr-only" />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
