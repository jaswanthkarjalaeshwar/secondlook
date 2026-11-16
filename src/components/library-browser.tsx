"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Empty, VERTICAL_LABEL } from "./ui/basics";

type Item = { id: string; vertical: string; moduleCode: string; title: string; tagline: string; difficulty: string; competencies: string[]; node: ReactNode };

/** Search and filters over the playable scenarios. Rows themselves are rendered on the server. */
export function LibraryBrowser({ items, verticals, initialQuery }: { items: Item[]; verticals: string[]; initialQuery?: string }) {
  const [q, setQ] = useState(initialQuery ?? "");
  const [vertical, setVertical] = useState("all");
  const [difficulty, setDifficulty] = useState("all");
  const shown = useMemo(
    () =>
      items.filter(
        (s) =>
          (vertical === "all" || s.vertical === vertical) &&
          (difficulty === "all" || s.difficulty === difficulty) &&
          `${s.title} ${s.tagline} ${s.moduleCode} ${s.competencies.join(" ")}`.toLowerCase().includes(q.trim().toLowerCase()),
      ),
    [items, q, vertical, difficulty],
  );
  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[220px] flex-1">
          <label htmlFor="lib-q" className="mb-1 block text-[12.5px] font-semibold">
            Search
          </label>
          <input id="lib-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title, module code or competency" className="field" />
        </div>
        {verticals.length > 1 ? (
          <div>
            <label htmlFor="lib-v" className="mb-1 block text-[12.5px] font-semibold">
              Workspace
            </label>
            <select id="lib-v" value={vertical} onChange={(e) => setVertical(e.target.value)} className="field !w-48">
              <option value="all">All workspaces</option>
              {verticals.map((v) => (
                <option key={v} value={v}>
                  {VERTICAL_LABEL[v]}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <div>
          <label htmlFor="lib-d" className="mb-1 block text-[12.5px] font-semibold">
            Difficulty
          </label>
          <select id="lib-d" value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="field !w-44">
            <option value="all">Any difficulty</option>
            <option value="foundation">Foundation</option>
            <option value="intermediate">Intermediate</option>
            <option value="advanced">Advanced</option>
          </select>
        </div>
        <p className="pb-2 text-[12.5px] text-ink-3" aria-live="polite">
          {shown.length} of {items.length} simulations
        </p>
      </div>
      <div className="mt-4">
        {shown.length ? (
          <ul className="panel divide-y divide-line">
            {shown.map((s) => (
              <Fragment key={s.id}>{s.node}</Fragment>
            ))}
          </ul>
        ) : (
          <Empty title="No simulation matches those filters">Clear the search or choose a different workspace or difficulty.</Empty>
        )}
      </div>
    </div>
  );
}
