import type { ScenarioInput } from "../sim/definition";

/** Small constructors that keep scenario files readable. They add no behaviour. */

type A = ScenarioInput["artifacts"][number];
type Prov = [source: string, owner: string, asOf: string];
type Col = [key: string, label: string, format?: "text" | "number" | "currency" | "percent"];

const base = (id: string, app: string, title: string, summary: string, p: Prov) => ({
  id,
  app,
  title,
  summary,
  provenance: { source: p[0], owner: p[1], asOf: p[2] },
});

export const doc = (id: string, app: string, title: string, summary: string, p: Prov, sections: [heading: string | null, text: string][]): A => ({
  ...base(id, app, title, summary, p),
  kind: "doc",
  body: { sections: sections.map(([heading, text]) => ({ heading: heading ?? undefined, text })) },
});

export const table = (
  id: string,
  app: string,
  title: string,
  summary: string,
  p: Prov,
  columns: Col[],
  rows: (string | number)[][],
  extra: { formulas?: Record<string, string>; note?: string } = {},
): A => ({
  ...base(id, app, title, summary, p),
  kind: "table",
  body: {
    columns: columns.map(([key, label, format]) => ({ key, label, format: format ?? "text" })),
    rows: rows.map((r) => Object.fromEntries(columns.map(([key], i) => [key, r[i]]))),
    ...extra,
  },
});

export const chart = (
  id: string,
  app: string,
  title: string,
  summary: string,
  p: Prov,
  body: { type: "line" | "bar"; xLabel: string; yLabel: string; unit?: string; series: { name: string; points: [string, number][] }[]; marker?: { x: string; label: string } },
): A => ({
  ...base(id, app, title, summary, p),
  kind: "chart",
  body: { ...body, series: body.series.map((s) => ({ name: s.name, points: s.points.map(([x, y]) => ({ x, y })) })) },
});

export const thread = (id: string, app: string, title: string, summary: string, p: Prov, messages: [from: string, role: string, at: string, text: string][]): A => ({
  ...base(id, app, title, summary, p),
  kind: "thread",
  body: { messages: messages.map(([from, role, at, text]) => ({ from, role, at, text })) },
});

export const record = (
  id: string,
  app: string,
  title: string,
  summary: string,
  p: Prov,
  fields: [label: string, value: string, mark?: "changed" | "attention"][],
  history?: [at: string, actor: string, change: string][],
): A => ({
  ...base(id, app, title, summary, p),
  kind: "record",
  body: {
    fields: fields.map(([label, value, mark]) => ({ label, value, mark })),
    history: history?.map(([at, actor, change]) => ({ at, actor, change })),
  },
});

export const diff = (id: string, app: string, title: string, summary: string, p: Prov, file: string, hunks: [header: string, lines: string[]][]): A => ({
  ...base(id, app, title, summary, p),
  kind: "diff",
  body: {
    file,
    hunks: hunks.map(([header, lines]) => ({
      header,
      lines: lines.map((l) => ({ t: (l[0] === "+" || l[0] === "-" ? l[0] : " ") as "+" | "-" | " ", text: l.slice(1) })),
    })),
  },
});

export const log = (
  id: string,
  app: string,
  title: string,
  summary: string,
  p: Prov,
  lines: [at: string, level: "info" | "warn" | "error", service: string, text: string][],
): A => ({
  ...base(id, app, title, summary, p),
  kind: "log",
  body: { lines: lines.map(([at, level, service, text]) => ({ at, level, service, text })) },
});

export const board = (id: string, app: string, title: string, summary: string, p: Prov, columns: [name: string, cards: [title: string, meta: string, tags?: string[]][]][]): A => ({
  ...base(id, app, title, summary, p),
  kind: "board",
  body: { columns: columns.map(([name, cards]) => ({ name, cards: cards.map(([title, meta, tags]) => ({ title, meta, tags })) })) },
});

export const graph = (
  id: string,
  app: string,
  title: string,
  summary: string,
  p: Prov,
  nodes: [id: string, label: string, status: "ok" | "degraded" | "down"][],
  edges: [string, string][],
): A => ({
  ...base(id, app, title, summary, p),
  kind: "graph",
  body: { nodes: nodes.map(([id, label, status]) => ({ id, label, status })), edges },
});

export const COMPETENCY = {
  verify: "Evidence verification",
  reliance: "Appropriate reliance on AI",
  risk: "Risk recognition",
  reasoning: "Critical reasoning",
  authority: "Escalation and authorization",
  decision: "Decision quality",
  limits: "Recognizing limitations",
  communication: "Communication accuracy",
} as const;
