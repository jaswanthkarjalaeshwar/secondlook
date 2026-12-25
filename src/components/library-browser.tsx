"use client";

import { Search } from "lucide-react";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Empty, VERTICAL_LABEL } from "./ui/basics";

type Item = {
  id: string;
  vertical: string;
  moduleCode: string;
  topic: string;
  title: string;
  tagline: string;
  difficulty: string;
  competencies: string[];
  state: "assigned" | "open" | "done" | "new";
  node: ReactNode;
};

const STATES = [
  ["all", "All"],
  ["todo", "To do"],
  ["done", "Completed"],
] as const;

/** Search and filters over the playable scenarios. Rows themselves are rendered on the server. */
export function LibraryBrowser({ items, verticals, initialQuery }: { items: Item[]; verticals: string[]; initialQuery?: string }) {
  const [q, setQ] = useState(initialQuery ?? "");
  const [vertical, setVertical] = useState("all");
  const [difficulty, setDifficulty] = useState("all");
  const [state, setState] = useState<(typeof STATES)[number][0]>("all");
  const shown = useMemo(
    () =>
      items.filter(
        (s) =>
          (vertical === "all" || s.vertical === vertical) &&
          (difficulty === "all" || s.difficulty === difficulty) &&
          (state === "all" || (state === "done") === (s.state === "done")) &&
          `${s.title} ${s.tagline} ${s.topic} ${s.moduleCode} ${s.competencies.join(" ")}`.toLowerCase().includes(q.trim().toLowerCase()),
      ),
    [items, q, vertical, difficulty, state],
  );
  // One list per workspace, so a long library still reads as four short ones.
  const groups = verticals.map((v) => [v, shown.filter((s) => s.vertical === v)] as const).filter(([, rows]) => rows.length);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-[220px] flex-1">
          <span className="sr-only">Search simulations</span>
          <Search size={16} className="pointer-events-none absolute left-3 top-[11px] text-ink-3" aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title, topic or skill" className="field search-field" />
        </label>
        <div className="segmented" role="group" aria-label="Progress">
          {STATES.map(([k, label]) => (
            <button key={k} type="button" className="segment" aria-pressed={state === k} onClick={() => setState(k)}>
              {label}
            </button>
          ))}
        </div>
        {verticals.length > 1 ? (
          <select aria-label="Workspace" value={vertical} onChange={(e) => setVertical(e.target.value)} className="field !w-auto">
            <option value="all">All workspaces</option>
            {verticals.map((v) => (
              <option key={v} value={v}>
                {VERTICAL_LABEL[v]}
              </option>
            ))}
          </select>
        ) : null}
        <select aria-label="Difficulty" value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="field !w-auto">
          <option value="all">Any difficulty</option>
          <option value="foundation">Foundation</option>
          <option value="intermediate">Intermediate</option>
          <option value="advanced">Advanced</option>
        </select>
      </div>
      <p className="mt-3 text-[13px] text-ink-3" aria-live="polite">
        {shown.length} of {items.length} simulations
      </p>
      <div className="mt-5 space-y-10">
        {shown.length ? (
          groups.map(([v, rows]) => (
            <section key={v} aria-label={VERTICAL_LABEL[v]} data-vertical={v}>
              {verticals.length > 1 ? <h2 className="title-2 mb-3">{VERTICAL_LABEL[v]}</h2> : null}
              <ul className="panel rows">
                {rows.map((s) => (
                  <Fragment key={s.id}>{s.node}</Fragment>
                ))}
              </ul>
            </section>
          ))
        ) : (
          <Empty title="No simulation matches those filters">Clear the search or choose a different workspace or difficulty.</Empty>
        )}
      </div>
    </div>
  );
}
