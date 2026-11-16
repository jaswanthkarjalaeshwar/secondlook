"use client";

import { useId, useState } from "react";

type Series = { name: string; points: { x: string; y: number }[] };
const HUES = ["var(--accent)", "var(--ink-3)", "var(--v-customer)", "var(--v-engineering)"];
const fmt = (n: number) => (Math.abs(n) >= 1000 ? n.toLocaleString("en-US") : String(Math.round(n * 100) / 100));

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / p / (v / p > 5 ? 2 : v / p > 2 ? 1 : 0.5)) * p * (v / p > 5 ? 2 : v / p > 2 ? 1 : 0.5);
}

/**
 * Line or bar chart with direct labels, hover values and a data table.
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
  const W = 640;
  const H = height;
  const pad = { l: 46, r: 16, t: 14, b: 34 };
  const max = niceMax(Math.max(...series.flatMap((s) => s.points.map((p) => p.y)), 0));
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const band = iw / Math.max(xs.length, 1);
  const cx = (i: number) => pad.l + band * (i + 0.5);
  const cy = (v: number) => pad.t + ih - (v / max) * ih;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const barW = Math.min(46, (band * 0.7) / series.length);

  if (xs.length === 0) return <p className="rounded-[8px] border border-dashed border-line-strong px-4 py-6 text-center text-[13px] text-ink-2">No data in this range.</p>;

  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-labelledby={`${id}-t`} onMouseLeave={() => setHover(null)}>
        <title id={`${id}-t`}>{`${yLabel} by ${xLabel}. ${series.map((s) => `${s.name}: ${s.points.map((p) => `${p.x} ${fmt(p.y)}${unit}`).join(", ")}`).join(". ")}`}</title>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={cy(t)} y2={cy(t)} stroke="var(--line)" strokeWidth="1" />
            <text x={pad.l - 8} y={cy(t) + 4} textAnchor="end" fontSize="11" fill="var(--ink-3)" className="num">
              {fmt(t)}
            </text>
          </g>
        ))}
        {marker && xs.includes(marker.x) ? (
          <g>
            <line x1={cx(xs.indexOf(marker.x))} x2={cx(xs.indexOf(marker.x))} y1={pad.t} y2={pad.t + ih} stroke="var(--ink-2)" strokeDasharray="3 3" />
            <text x={cx(xs.indexOf(marker.x)) + 6} y={pad.t + 11} fontSize="11" fill="var(--ink-2)">
              {marker.label}
            </text>
          </g>
        ) : null}
        {type === "bar"
          ? series.map((s, si) =>
              s.points.map((p, i) => (
                <rect
                  key={`${si}-${i}`}
                  x={cx(i) - (barW * series.length) / 2 + si * barW}
                  y={cy(p.y)}
                  width={barW - 2}
                  height={Math.max(0, pad.t + ih - cy(p.y))}
                  rx="2"
                  fill={HUES[si % HUES.length]}
                  opacity={hover === null || hover === i ? 1 : 0.45}
                />
              )),
            )
          : series.map((s, si) => (
              <g key={si}>
                <polyline fill="none" stroke={HUES[si % HUES.length]} strokeWidth="2" strokeLinejoin="round" points={s.points.map((p, i) => `${cx(i)},${cy(p.y)}`).join(" ")} />
                {s.points.map((p, i) => (
                  <circle key={i} cx={cx(i)} cy={cy(p.y)} r={hover === i ? 4.5 : 3} fill="var(--surface)" stroke={HUES[si % HUES.length]} strokeWidth="2" />
                ))}
                <text x={cx(s.points.length - 1) - 4} y={cy(s.points[s.points.length - 1].y) - 9} textAnchor="end" fontSize="11.5" fontWeight="600" fill={HUES[si % HUES.length]}>
                  {s.name}
                </text>
              </g>
            ))}
        {xs.map((x, i) => (
          <g key={x}>
            <text x={cx(i)} y={H - 12} textAnchor="middle" fontSize="11" fill="var(--ink-2)">
              {x.length > 16 ? `${x.slice(0, 15)}…` : x}
            </text>
            <rect x={pad.l + band * i} y={pad.t} width={band} height={ih} fill="transparent" onMouseEnter={() => setHover(i)} />
          </g>
        ))}
        {hover !== null ? (
          <g pointerEvents="none">
            {series.map((s, si) => (
              <text
                key={si}
                x={Math.min(cx(hover), W - 90)}
                y={pad.t + 12 + si * 14}
                fontSize="11.5"
                fill="var(--ink)"
                className="num"
                fontWeight="600"
              >{`${series.length > 1 ? s.name + ": " : ""}${fmt(s.points[hover]?.y ?? 0)}${unit}`}</text>
            ))}
          </g>
        ) : null}
      </svg>
      <figcaption className="mt-1 flex items-center justify-between gap-3 text-[12px] text-ink-3">
        <span>
          {yLabel}
          {unit ? ` (${unit.trim()})` : ""}, by {xLabel.toLowerCase()}
        </span>
        <button type="button" className="btn btn-quiet btn-sm" aria-expanded={showData} onClick={() => setShowData((v) => !v)}>
          {showData ? "Hide data" : "Show data"}
        </button>
      </figcaption>
      {showData ? (
        <div className="mt-2 overflow-x-auto rounded-[8px] border border-line">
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
                  <th scope="row" className="!bg-transparent !font-normal !text-ink">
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
  const colour = { primary: "var(--primary)", good: "var(--good)", bad: "var(--bad)", warn: "var(--warn)" }[tone];
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[13px]">{label}</span>
        <span className="num text-[13px] font-medium">{d === 0 ? "No data" : `${Math.round(p * 10) / 10}%`}</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-sunken" role="img" aria-label={`${label}: ${n} of ${d} ${basisNoun}`}>
        <div className="h-full rounded-full" style={{ width: `${p}%`, background: colour }} />
      </div>
      <p className="mt-1 text-[12px] text-ink-3">
        {n} of {d} {basisNoun}
      </p>
    </div>
  );
}
