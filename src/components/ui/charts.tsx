"use client";

import { useEffect, useId, useRef, useState } from "react";

type Series = { name: string; points: { x: string; y: number }[] };
const HUES = ["var(--accent)", "var(--ink-3)", "var(--v-customer)", "var(--v-engineering)"];
const fmt = (n: number) => (Math.abs(n) >= 1000 ? n.toLocaleString("en-US") : String(Math.round(n * 100) / 100));

/** Round tick values (0, 25, 50 ...) covering `v`, never more than six of them. */
function scale(v: number): number[] {
  if (v <= 0) return [0, 1];
  const raw = v / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= raw)!;
  return Array.from({ length: Math.ceil(v / step - 1e-9) + 1 }, (_, i) => Number((i * step).toPrecision(12)));
}

/**
 * Line or bar chart with a hover readout and a data table. A legend appears only when there is
 * more than one series; with one, the caption already says what is plotted.
 * The table is always available: a chart is never the only way to read the numbers.
 */
export function Chart({
  type,
  series,
  xLabel,
  yLabel,
  unit = "",
  marker,
  height = 220,
}: {
  type: "line" | "bar";
  series: Series[];
  xLabel: string;
  yLabel: string;
  unit?: string;
  marker?: { x: string; label: string };
  height?: number;
}) {
  const [showData, setShowData] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const id = useId();
  const xs = series[0]?.points.map((p) => p.x) ?? [];
  // The drawing is as wide as its container, so labels stay the same size on a phone and a desktop.
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(560);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const seen = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  const H = height;
  const pad = { l: 46, r: 12, t: 14, b: 32 };
  const ticks = scale(Math.max(...series.flatMap((s) => s.points.map((p) => p.y)), 0));
  const max = ticks[ticks.length - 1];
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const band = iw / Math.max(xs.length, 1);
  const cx = (i: number) => pad.l + band * (i + 0.5);
  const cy = (v: number) => pad.t + ih - (v / max) * ih;
  // Thin marks: a bar is never wider than 24px, and touching bars keep a 2px gap.
  const barW = Math.min(24, (band * 0.6) / series.length);
  const labelEvery = Math.ceil(xs.length / Math.max(1, Math.floor(iw / (Math.max(...xs.map((x) => Math.min(x.length, 16)), 4) * 6.6))));
  const single = series.length === 1;

  if (xs.length === 0) return <p className="well px-4 py-8 text-center text-[14px] text-ink-2">No data in this range.</p>;

  return (
    <figure className="m-0">
      {single ? null : (
        <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-2">
          {series.map((s, si) => (
            <li key={s.name} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-[3px]" style={{ background: HUES[si % HUES.length] }} aria-hidden="true" />
              {s.name}
            </li>
          ))}
        </ul>
      )}
      <div ref={box} className="relative" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-labelledby={`${id}-t`}>
          <title id={`${id}-t`}>{`${yLabel} by ${xLabel}. ${series.map((s) => `${s.name}: ${s.points.map((p) => `${p.x} ${fmt(p.y)}${unit}`).join(", ")}`).join(". ")}`}</title>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={cy(t)} y2={cy(t)} stroke="var(--line)" strokeWidth="1" />
              <text x={pad.l - 10} y={cy(t) + 4} textAnchor="end" fontSize="11.5" fill="var(--ink-3)" className="num">
                {fmt(t)}
              </text>
            </g>
          ))}
          {hover !== null ? <line x1={cx(hover)} x2={cx(hover)} y1={pad.t} y2={pad.t + ih} stroke="var(--line-strong)" strokeWidth="1" /> : null}
          {type === "bar"
            ? series.map((s, si) =>
                s.points.map((p, i) => {
                  const h = Math.max(0, pad.t + ih - cy(p.y));
                  const x = cx(i) - (barW * series.length) / 2 + si * barW + (single ? 0 : 1);
                  const w = barW - (single ? 0 : 2);
                  const r = Math.min(4, h, w / 2);
                  return (
                    <path
                      key={`${si}-${i}`}
                      d={`M${x} ${pad.t + ih}V${cy(p.y) + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${pad.t + ih}z`}
                      fill={HUES[si % HUES.length]}
                      opacity={hover === null || hover === i ? 1 : 0.4}
                    />
                  );
                }),
              )
            : series.map((s, si) => {
                const pts = s.points.map((p, i) => `${cx(i)},${cy(p.y)}`);
                return (
                  <g key={si}>
                    {single && s.points.length > 1 ? (
                      <polygon points={`${cx(0)},${pad.t + ih} ${pts.join(" ")} ${cx(s.points.length - 1)},${pad.t + ih}`} fill={HUES[0]} opacity="0.1" />
                    ) : null}
                    <polyline fill="none" stroke={HUES[si % HUES.length]} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" points={pts.join(" ")} />
                    {s.points.map((p, i) => (
                      <circle key={i} cx={cx(i)} cy={cy(p.y)} r={hover === i ? 5.5 : 4} fill={HUES[si % HUES.length]} stroke="var(--surface)" strokeWidth="2" />
                    ))}
                  </g>
                );
              })}
          {marker && xs.includes(marker.x) ? (
            <g>
              <line x1={cx(xs.indexOf(marker.x))} x2={cx(xs.indexOf(marker.x))} y1={pad.t} y2={pad.t + ih} stroke="var(--ink-2)" strokeWidth="1.5" strokeDasharray="6 4" />
              <text
                x={cx(xs.indexOf(marker.x)) + (cx(xs.indexOf(marker.x)) > W * 0.6 ? -8 : 8)}
                y={pad.t + 11}
                textAnchor={cx(xs.indexOf(marker.x)) > W * 0.6 ? "end" : "start"}
                fontSize="12"
                fontWeight="600"
                fill="var(--ink-2)"
              >
                {marker.label}
              </text>
            </g>
          ) : null}
          {xs.map((x, i) => (
            <g key={x}>
              {i % labelEvery === 0 ? (
                <text x={cx(i)} y={H - 10} textAnchor="middle" fontSize="11.5" fill="var(--ink-3)">
                  {x.length > 16 ? `${x.slice(0, 15)}…` : x}
                </text>
              ) : null}
              <rect x={pad.l + band * i} y={pad.t} width={band} height={ih} fill="transparent" onMouseEnter={() => setHover(i)} />
            </g>
          ))}
        </svg>
        {hover !== null ? (
          <div
            className="menu-panel pointer-events-none absolute top-1 !rounded-[10px] !px-3 !py-2 text-[12.5px]"
            style={{ left: `${(cx(hover) / W) * 100}%`, transform: `translateX(${cx(hover) > W * 0.6 ? "calc(-100% - 12px)" : "12px"})` }}
          >
            <p className="text-ink-3">{xs[hover]}</p>
            {series.map((s) => (
              <p key={s.name} className="num whitespace-nowrap font-semibold">
                {single ? null : <span className="font-normal text-ink-2">{s.name} </span>}
                {fmt(s.points[hover]?.y ?? 0)}
                {unit}
              </p>
            ))}
          </div>
        ) : null}
      </div>
      <figcaption className="mt-2 flex items-center justify-between gap-3 text-[12.5px] text-ink-3">
        <span>
          {yLabel}
          {unit ? ` (${unit.trim()})` : ""}, by {xLabel.toLowerCase()}
        </span>
        <button type="button" className="btn btn-link !text-[13px]" aria-expanded={showData} onClick={() => setShowData((v) => !v)}>
          {showData ? "Hide data" : "Show data"}
        </button>
      </figcaption>
      {showData ? (
        <div className="well mt-3 overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th scope="col">{xLabel}</th>
                {series.map((s) => (
                  <th key={s.name} scope="col" className="!text-right">
                    {s.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {xs.map((x, i) => (
                <tr key={x}>
                  <th scope="row" className="!font-normal">
                    {x}
                  </th>
                  {series.map((s) => (
                    <td key={s.name} className="num text-right">
                      {fmt(s.points[i]?.y ?? 0)}
                      {unit}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </figure>
  );
}

/** Horizontal proportion bar with its label and basis written out. */
export function Meter({ label, n, d, tone = "primary", basisNoun }: { label: string; n: number; d: number; tone?: "primary" | "good" | "bad" | "warn"; basisNoun: string }) {
  const p = d === 0 ? 0 : (n / d) * 100;
  const colour = { primary: "var(--fill)", good: "var(--good)", bad: "var(--bad)", warn: "var(--warn)" }[tone];
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[14px] font-medium">{label}</span>
        <span className="num text-[14px] font-semibold">{d === 0 ? "No data" : `${Math.round(p * 10) / 10}%`}</span>
      </div>
      <Bar className="mt-2" n={n} d={d} colour={colour} label={`${label}: ${n} of ${d} ${basisNoun}`} />
      <p className="mt-1.5 text-[12.5px] text-ink-3">
        {n} of {d} {basisNoun}
      </p>
    </div>
  );
}

/** The track and fill on their own. Leave out the label where the numbers are written beside it. */
export function Bar({ n, d, colour = "var(--fill)", label, className = "" }: { n: number; d: number; colour?: string; label?: string; className?: string }) {
  return (
    <span className={`block h-1.5 overflow-hidden rounded-full bg-control ${className}`} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      <span className="block h-full rounded-full" style={{ width: `${d === 0 ? 0 : (n / d) * 100}%`, background: colour }} />
    </span>
  );
}
