"use client";

import clsx from "clsx";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useMemo, useState } from "react";
import type { Artifact } from "@/server/sim/definition";
import { Chart } from "../ui/charts";

type Of<K extends Artifact["kind"]> = Extract<Artifact, { kind: K }>;

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
function cell(v: string | number, format: string) {
  if (typeof v !== "number") return v;
  if (format === "currency") return money(v);
  if (format === "percent") return `${v}%`;
  return v.toLocaleString("en-US");
}

function TableView({ a }: { a: Of<"table"> }) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const { columns, formulas } = a.body;
  const rows = useMemo(() => {
    let r = a.body.rows.map((row, i) => ({ row, i }));
    if (q.trim()) r = r.filter(({ row }) => Object.values(row).some((v) => String(v).toLowerCase().includes(q.toLowerCase())));
    if (sort) r = [...r].sort((x, y) => (x.row[sort.key] > y.row[sort.key] ? 1 : x.row[sort.key] < y.row[sort.key] ? -1 : 0) * sort.dir);
    return r;
  }, [a.body.rows, q, sort]);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor={`q-${a.id}`}>
          Filter rows
        </label>
        <input id={`q-${a.id}`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter rows" className="field !w-56" />
        <span className="text-[12.5px] text-ink-3" aria-live="polite">
          {rows.length} of {a.body.rows.length} rows
        </span>
      </div>
      {formulas ? (
        <div className="mb-2 flex items-center gap-2 rounded-[6px] border border-line bg-sunken px-3 py-1.5">
          <span className="num text-[12px] font-semibold text-ink-2">fx</span>
          <span className="num text-[13px]">{picked ? (formulas[picked] ?? "Entered value, no formula") : "Select a value to see how it was calculated"}</span>
        </div>
      ) : null}
      <div className="overflow-x-auto rounded-[8px] border border-line">
        <table className="table-base">
          <thead>
            <tr>
              {columns.map((c) => {
                const active = sort?.key === c.key;
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
                    className={c.format !== "text" ? "!text-right" : undefined}
                  >
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 font-semibold hover:text-ink"
                      onClick={() => setSort(active ? (sort.dir === 1 ? { key: c.key, dir: -1 } : null) : { key: c.key, dir: 1 })}
                    >
                      {c.label}
                      {active ? sort.dir === 1 ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" /> : null}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="py-6 text-center text-ink-2">
                  No rows match that filter. Clear it to see all {a.body.rows.length}.
                </td>
              </tr>
            ) : null}
            {rows.map(({ row, i }) => (
              <tr key={i}>
                {columns.map((c) => {
                  const k = `${i}:${c.key}`;
                  const content = cell(row[c.key], c.format);
                  return (
                    <td key={c.key} className={clsx(c.format !== "text" && "num text-right", picked === k && "bg-primary-soft")}>
                      {formulas ? (
                        <button
                          type="button"
                          className="w-full text-inherit"
                          style={{ textAlign: "inherit" }}
                          onClick={() => setPicked(k)}
                          aria-label={`${c.label}: ${content}. Show formula`}
                        >
                          {content}
                        </button>
                      ) : (
                        content
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {a.body.note ? <p className="mt-3 max-w-[72ch] text-[13px] text-ink-2">{a.body.note}</p> : null}
    </div>
  );
}

function LogView({ a }: { a: Of<"log"> }) {
  const [level, setLevel] = useState<"all" | "error" | "warn" | "info">("all");
  const [q, setQ] = useState("");
  const lines = a.body.lines.filter((l) => (level === "all" || l.level === level) && l.text.toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Log level" className="flex rounded-[6px] border border-line-strong">
          {(["all", "error", "warn", "info"] as const).map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={level === l}
              onClick={() => setLevel(l)}
              className={clsx("h-8 px-3 text-[12.5px] capitalize first:rounded-l-[5px] last:rounded-r-[5px]", level === l ? "bg-ink text-white" : "hover:bg-sunken")}
            >
              {l}
            </button>
          ))}
        </div>
        <label className="sr-only" htmlFor={`lq-${a.id}`}>
          Search logs
        </label>
        <input id={`lq-${a.id}`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search log text" className="field !w-56" />
        <span className="text-[12.5px] text-ink-3" aria-live="polite">
          {lines.length} lines
        </span>
      </div>
      <ol className="num overflow-x-auto rounded-[8px] border border-line bg-sunken py-2 text-[12.5px] leading-relaxed">
        {lines.length === 0 ? <li className="px-3 py-3 font-sans text-ink-2">No log lines match.</li> : null}
        {lines.map((l, i) => (
          <li key={i} className="grid grid-cols-[72px_52px_1fr] gap-2 whitespace-pre-wrap px-3 py-0.5">
            <span className="text-ink-3">{l.at}</span>
            <span className={clsx("font-semibold uppercase", l.level === "error" && "text-bad", l.level === "warn" && "text-warn", l.level === "info" && "text-ink-2")}>
              {l.level}
            </span>
            <span>{l.text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function GraphView({ a }: { a: Of<"graph"> }) {
  const [hub, ...rest] = a.body.nodes;
  const colour = { ok: "var(--good)", degraded: "var(--warn)", down: "var(--bad)" };
  const word = { ok: "Healthy", degraded: "Degraded", down: "Down" };
  const W = 620,
    H = 250;
  const pos = (i: number) => ({ x: 90 + (i * (W - 180)) / Math.max(rest.length - 1, 1), y: 195 });
  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block w-full max-w-[640px]"
        role="img"
        aria-label={`Dependency map. ${a.body.nodes.map((n) => `${n.label}: ${word[n.status]}`).join(". ")}`}
      >
        {rest.map((n, i) => (
          <line key={n.id} x1={W / 2} y1={62} x2={pos(i).x} y2={pos(i).y - 22} stroke="var(--line-strong)" strokeWidth="1.5" />
        ))}
        {[{ n: hub, x: W / 2, y: 40 }, ...rest.map((n, i) => ({ n, ...pos(i) }))].map(({ n, x, y }) => (
          <g key={n.id}>
            <rect x={x - 74} y={y - 22} width="148" height="44" rx="6" fill="var(--surface)" stroke="var(--line-strong)" />
            <circle cx={x - 58} cy={y} r="5" fill={colour[n.status]} />
            <text x={x - 46} y={y - 2} fontSize="12" fontWeight="600" fill="var(--ink)">
              {n.label}
            </text>
            <text x={x - 46} y={y + 13} fontSize="11" fill="var(--ink-2)">
              {word[n.status]}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

/** Renders one piece of evidence. Each kind looks like the business application it comes from. */
export function ArtifactView({ artifact: a }: { artifact: Artifact }) {
  switch (a.kind) {
    case "doc":
      return (
        <div className="prose-doc">
          {a.body.sections.map((s, i) => (
            <section key={i} className="mt-5 first:mt-0">
              {s.heading ? <h3 className="mb-1 text-[15px] font-semibold">{s.heading}</h3> : null}
              <p>{s.text}</p>
            </section>
          ))}
        </div>
      );
    case "table":
      return <TableView a={a} />;
    case "chart":
      return (
        <div className="max-w-[720px]">
          <Chart {...a.body} />
        </div>
      );
    case "thread":
      return (
        <ol className="max-w-[70ch] space-y-4">
          {a.body.messages.map((m, i) => (
            <li key={i} className="border-l-2 border-line pl-4">
              <p className="text-[13px]">
                <span className="font-semibold">{m.from}</span>
                {m.role ? <span className="text-ink-2"> · {m.role}</span> : null}
                <span className="num ml-2 text-[12px] text-ink-3">{m.at}</span>
              </p>
              <p className="mt-1 text-[14.5px] leading-relaxed">{m.text}</p>
            </li>
          ))}
        </ol>
      );
    case "record":
      return (
        <div className="max-w-[760px]">
          <dl className="overflow-hidden rounded-[8px] border border-line">
            {a.body.fields.map((f) => (
              <div key={f.label} className="grid grid-cols-[minmax(140px,220px)_1fr] gap-3 border-b border-line px-3.5 py-2 last:border-b-0">
                <dt className="text-ink-2">{f.label}</dt>
                <dd className="flex flex-wrap items-center gap-2">
                  <span>{f.value}</span>
                  {f.mark === "changed" ? <span className="tag tag-warn">Recently changed</span> : null}
                  {f.mark === "attention" ? <span className="tag tag-warn">Needs attention</span> : null}
                </dd>
              </div>
            ))}
          </dl>
          {a.body.history ? (
            <>
              <h3 className="mb-2 mt-6 text-[14px] font-semibold">Change history</h3>
              <ol className="space-y-2">
                {a.body.history.map((h, i) => (
                  <li key={i} className="grid grid-cols-[96px_1fr] gap-3 text-[13px]">
                    <span className="num text-ink-3">{h.at}</span>
                    <span>
                      <span className="font-semibold">{h.actor}</span>: {h.change}
                    </span>
                  </li>
                ))}
              </ol>
            </>
          ) : null}
        </div>
      );
    case "diff":
      return (
        <div className="overflow-x-auto rounded-[8px] border border-line">
          <p className="num border-b border-line bg-sunken px-3 py-1.5 text-[12.5px] font-semibold">{a.body.file}</p>
          {a.body.hunks.map((h, i) => (
            <div key={i}>
              <p className="num bg-primary-soft px-3 py-1 text-[12px] text-ink-2">{h.header}</p>
              <pre className="num text-[12.5px] leading-relaxed">
                {h.lines.map((l, j) => (
                  <div key={j} className={clsx("px-3", l.t === "+" && "bg-good-soft", l.t === "-" && "bg-bad-soft")}>
                    <span className="mr-3 inline-block w-3 select-none text-ink-3" aria-hidden="true">
                      {l.t}
                    </span>
                    <span className="sr-only">{l.t === "+" ? "Added: " : l.t === "-" ? "Removed: " : ""}</span>
                    {l.text}
                  </div>
                ))}
              </pre>
            </div>
          ))}
        </div>
      );
    case "log":
      return <LogView a={a} />;
    case "board":
      return (
        <div className="grid gap-3 md:grid-cols-3">
          {a.body.columns.map((c) => (
            <section key={c.name} className="rounded-[8px] bg-sunken p-2.5">
              <h3 className="px-1 pb-2 text-[13px] font-semibold">
                {c.name} <span className="num font-normal text-ink-3">{c.cards.length}</span>
              </h3>
              <ul className="space-y-2">
                {c.cards.map((k) => (
                  <li key={k.title} className="rounded-[6px] border border-line bg-surface p-2.5">
                    <p className="font-semibold">{k.title}</p>
                    <p className="mt-0.5 text-[12.5px] text-ink-2">{k.meta}</p>
                    {k.tags?.length ? (
                      <p className="mt-1.5 flex flex-wrap gap-1">
                        {k.tags.map((t) => (
                          <span key={t} className="tag">
                            {t}
                          </span>
                        ))}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      );
    case "graph":
      return <GraphView a={a} />;
  }
}
