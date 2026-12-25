"use client";

import clsx from "clsx";
import { ChevronDown, ChevronRight, ChevronUp, Plus, Trash2, X } from "lucide-react";
import { createContext, useContext, useId, type ReactNode } from "react";
import type { Condition } from "@/server/sim/definition";
import { Field } from "../ui/basics";
import { ask } from "@/components/ui/confirm";

/**
 * Form controls that read and write one path of a scenario definition. The definition stays the
 * single source: the JSON view and these forms edit the same text, so nothing can drift apart.
 */

export type Path = (string | number)[];
export type Ref = { id: string; label: string };
export type Refs = Record<"artifact" | "action" | "option" | "topic" | "claim" | "command" | "stage" | "character" | "metric" | "flag", Ref[]>;
type Ctx = {
  get: <T>(path: Path) => T | undefined;
  set: (path: Path, value: unknown) => void;
  editable: boolean;
  refs: Refs;
  /** The list item that is expanded, as "list.index". */
  open: string | null;
  setOpen: (key: string | null) => void;
  /** How many other places mention an id. */
  uses: (id: string) => number;
};
export const DefinitionContext = createContext<Ctx | null>(null);
export const useDef = () => useContext(DefinitionContext)!;

const at = (path: Path) => `st-${path.join("-")}`;
export const freshId = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 6)}`;

export function Text({
  label,
  path,
  rows,
  hint,
  placeholder,
  className,
}: {
  label: string;
  path: Path;
  rows?: number;
  hint?: ReactNode;
  placeholder?: string;
  className?: string;
}) {
  const { get, set } = useDef();
  const id = at(path);
  const shared = { id, className: "field", placeholder, value: String(get<string>(path) ?? ""), "aria-describedby": hint ? `${id}-hint` : undefined };
  return (
    <Field id={id} label={label} hint={hint} className={className}>
      {rows ? <textarea {...shared} rows={rows} onChange={(e) => set(path, e.target.value)} /> : <input {...shared} onChange={(e) => set(path, e.target.value)} />}
    </Field>
  );
}

export function Num({ label, path, min, max, hint }: { label: string; path: Path; min: number; max: number; hint?: ReactNode }) {
  const { get, set } = useDef();
  const id = at(path);
  return (
    <Field id={id} label={label} hint={hint}>
      <input id={id} type="number" min={min} max={max} className="field num !w-28" value={Number(get<number>(path) ?? min)} onChange={(e) => set(path, Number(e.target.value))} />
    </Field>
  );
}

export function Pick({ label, path, options, hint, empty }: { label: string; path: Path; options: readonly (readonly [string, string])[]; hint?: ReactNode; empty?: string }) {
  const { get, set } = useDef();
  const id = at(path);
  return (
    <Field id={id} label={label} hint={hint}>
      <select id={id} className="field" value={String(get<string>(path) ?? "")} onChange={(e) => set(path, e.target.value || undefined)}>
        {empty !== undefined ? <option value="">{empty}</option> : null}
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** Several of a known set, such as the documents that prove a fact. */
export function Many({ label, path, options, hint, empty }: { label: string; path: Path; options: Ref[]; hint?: string; empty?: string }) {
  const { get, set } = useDef();
  const value = get<string[]>(path) ?? [];
  return (
    <fieldset className="min-w-0">
      <legend className="text-[13px] font-semibold">{label}</legend>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {options.length === 0 ? <p className="text-[13px] text-ink-3">{empty ?? "Nothing to choose from yet."}</p> : null}
        {options.map((o) => {
          const on = value.includes(o.id);
          return (
            <button key={o.id} type="button" className="chip" aria-pressed={on} onClick={() => set(path, on ? value.filter((x) => x !== o.id) : [...value, o.id])}>
              <span className="truncate">{o.label || "Untitled"}</span>
            </button>
          );
        })}
      </div>
      {hint ? <p className="mt-1.5 text-[12.5px] text-ink-3">{hint}</p> : null}
    </fieldset>
  );
}

/** Short words separated by commas, stored as a list. */
export function Words({ label, path, hint, placeholder, optional }: { label: string; path: Path; hint?: ReactNode; placeholder?: string; optional?: boolean }) {
  const { get, set } = useDef();
  const id = at(path);
  const value = get<string[]>(path) ?? [];
  return (
    <Field id={id} label={label} hint={hint}>
      {/* Uncontrolled, so a comma being typed is not eaten; the key refreshes it when the list changes elsewhere. */}
      <input
        key={value.join("|")}
        id={id}
        className="field"
        placeholder={placeholder}
        defaultValue={value.join(", ")}
        onBlur={(e) => {
          const next = [
            ...new Set(
              e.target.value
                .split(",")
                .map((x) => x.trim())
                .filter(Boolean),
            ),
          ];
          if (next.join("|") !== value.join("|")) set(path, optional && !next.length ? undefined : next);
        }}
      />
    </Field>
  );
}

/** An ordered list whose items open one at a time. */
export function List<T>({
  path,
  title,
  meta,
  blank,
  add,
  empty,
  children,
  ordered,
}: {
  path: Path;
  title: (item: T, i: number) => string;
  meta?: (item: T, i: number) => ReactNode;
  blank: () => T;
  add: string;
  empty: string;
  ordered?: boolean;
  children: (item: T, path: Path, i: number) => ReactNode;
}) {
  const { get, set, editable, open, setOpen, uses } = useDef();
  const items = get<T[]>(path) ?? [];
  const key = (i: number) => `${path.join(".")}.${i}`;
  const move = (i: number, by: number) => {
    const next = [...items];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    set(path, next);
    setOpen(key(i + by));
  };
  const remove = async (i: number) => {
    const id = (items[i] as { id?: string }).id;
    const n = id ? uses(id) : 0;
    const name = title(items[i], i) || "this item";
    const body = n > 0 ? `It is used in ${n} other ${n === 1 ? "place" : "places"}. The checks will show what to fix.` : undefined;
    if (!(await ask({ title: `Remove "${name}"?`, body, action: "Remove" }))) return;
    set(
      path,
      items.filter((_, j) => j !== i),
    );
    setOpen(null);
  };
  return (
    <div>
      {items.length ? (
        <ul className="panel rows">
          {items.map((item, i) => {
            const isOpen = open === key(i);
            return (
              <li key={(item as { id?: string }).id ?? i}>
                {/* A native disclosure, so items can still be opened when the form is read only. */}
                <details open={isOpen} onToggle={(e) => (e.currentTarget.open ? setOpen(key(i)) : isOpen && setOpen(null))}>
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-3.5 [&::-webkit-details-marker]:hidden">
                    <ChevronRight size={16} className={clsx("flex-none text-ink-3 transition-transform", isOpen && "rotate-90")} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate font-medium">{title(item, i) || <span className="text-ink-3">Untitled</span>}</span>
                    {meta ? <span className="flex flex-none items-center gap-2 text-[13px] text-ink-3">{meta(item, i)}</span> : null}
                  </summary>
                  {isOpen ? (
                    <div className="space-y-5 px-5 pb-5 pt-1.5">
                      {children(item, [...path, i], i)}
                      {editable ? (
                        <div className="flex flex-wrap items-center gap-1 border-t border-line pt-4">
                          {ordered || items.length > 1 ? (
                            <>
                              <button type="button" className="btn btn-quiet btn-sm" disabled={i === 0} onClick={() => move(i, -1)}>
                                <ChevronUp size={15} aria-hidden="true" /> Move up
                              </button>
                              <button type="button" className="btn btn-quiet btn-sm" disabled={i === items.length - 1} onClick={() => move(i, 1)}>
                                <ChevronDown size={15} aria-hidden="true" /> Move down
                              </button>
                            </>
                          ) : null}
                          <button type="button" className="btn btn-quiet btn-sm ml-auto !text-bad" onClick={() => remove(i)}>
                            <Trash2 size={14} aria-hidden="true" /> Remove
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </details>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="well px-5 py-6 text-center text-[14px] text-ink-2">{empty}</p>
      )}
      {editable ? (
        <button
          type="button"
          className="btn btn-secondary btn-sm mt-3"
          onClick={() => {
            set(path, [...items, blank()]);
            setOpen(key(items.length));
          }}
        >
          <Plus size={15} aria-hidden="true" />
          {add}
        </button>
      ) : null}
    </div>
  );
}

export type GridColumn = { key: string; label: string; type?: "text" | "number" | "long"; options?: readonly (readonly [string, string])[]; width?: string };
type GridRow = Record<string, string | number | undefined>;

/** Rows typed like a small spreadsheet: table data, log lines, chat messages, chart points. */
export function Grid({
  label,
  columns,
  rows,
  onChange,
  onRemove,
  add,
}: {
  label: string;
  columns: GridColumn[];
  rows: GridRow[];
  onChange: (rows: GridRow[]) => void;
  onRemove?: (index: number) => void;
  add: string;
}) {
  const { editable } = useDef();
  const put = (i: number, key: string, v: string | number | undefined) => onChange(rows.map((r, j) => (j === i ? { ...r, [key]: v } : r)));
  return (
    <div>
      <p className="mb-1.5 text-[13px] font-semibold">{label}</p>
      <div className="relative overflow-x-auto rounded-[12px] border border-line">
        <table className="w-full border-collapse text-[14px]">
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className="whitespace-nowrap border-b border-line px-3 py-2 text-left text-[12.5px] font-medium text-ink-3" style={{ width: c.width }}>
                  {c.label || "Untitled"}
                </th>
              ))}
              {editable ? (
                <th className="w-9 border-b border-line">
                  <span className="sr-only">Remove</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="[&>td]:border-b [&>td]:border-line last:[&>td]:border-b-0">
                {columns.map((c) => {
                  const cls = "block w-full min-w-[90px] bg-transparent px-3 py-2 outline-none focus:bg-primary-soft";
                  const name = `${c.label}, row ${i + 1}`;
                  const v = r[c.key] ?? "";
                  return (
                    <td key={c.key} className="p-0 align-top">
                      {c.options ? (
                        <select aria-label={name} className={cls} value={String(v)} onChange={(e) => put(i, c.key, e.target.value || undefined)}>
                          {c.options.map(([val, l]) => (
                            <option key={val} value={val}>
                              {l}
                            </option>
                          ))}
                        </select>
                      ) : c.type === "long" ? (
                        <textarea
                          aria-label={name}
                          rows={2}
                          className={clsx(cls, "field-sizing-content min-w-[240px] resize-y")}
                          value={String(v)}
                          onChange={(e) => put(i, c.key, e.target.value)}
                        />
                      ) : (
                        <input
                          aria-label={name}
                          type={c.type === "number" ? "number" : "text"}
                          step="any"
                          className={clsx(cls, c.type === "number" && "num")}
                          value={v}
                          onChange={(e) => put(i, c.key, c.type === "number" && e.target.value !== "" ? Number(e.target.value) : e.target.value)}
                        />
                      )}
                    </td>
                  );
                })}
                {editable ? (
                  <td className="p-0 text-center align-top">
                    <button
                      type="button"
                      className="p-2.5 text-ink-3 hover:text-bad"
                      aria-label={`Remove row ${i + 1}`}
                      onClick={() => (onRemove ? onRemove(i) : onChange(rows.filter((_, j) => j !== i)))}
                    >
                      <X size={15} aria-hidden="true" />
                    </button>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editable ? (
        <button
          type="button"
          className="btn btn-link mt-2 text-[13.5px]"
          onClick={() => onChange([...rows, Object.fromEntries(columns.map((c) => [c.key, c.type === "number" ? 0 : (c.options?.[0][0] ?? "")]))])}
        >
          {add}
        </button>
      ) : null}
    </div>
  );
}

/* ---- Conditions ------------------------------------------------------------------------------ */

type LeafKind = "viewed" | "did" | "asked" | "challenged" | "decided" | "ran" | "reached" | "flag" | "step" | "metric";
const LEAVES: [LeafKind, label: string, ref: keyof Refs | null][] = [
  ["viewed", "opened the document", "artifact"],
  ["did", "done the action", "action"],
  ["asked", "asked the AI about", "topic"],
  ["challenged", "challenged the claim", "claim"],
  ["decided", "decided", "option"],
  ["ran", "run the command", "command"],
  ["reached", "reached the stage", "stage"],
  ["flag", "earned the marker", "flag"],
  ["step", "taken this many steps", null],
  ["metric", "seen the measure", "metric"],
];
type Group = { mode: "all" | "any"; items: Condition[] };
const asGroup = (c: Condition | undefined): Group =>
  !c ? { mode: "all", items: [] } : "all" in c ? { mode: "all", items: c.all } : "any" in c ? { mode: "any", items: c.any } : { mode: "all", items: [c] };
const fromGroup = (g: Group): Condition => (g.items.length === 1 ? g.items[0] : g.mode === "all" ? { all: g.items } : { any: g.items });
const isGroup = (c: Condition) => "all" in c || "any" in c;

function Leaf({ value, onChange }: { value: Condition; onChange: (c: Condition) => void }) {
  const { refs } = useDef();
  const kind = (Object.keys(value)[0] ?? "viewed") as LeafKind;
  const [, , source] = LEAVES.find(([k]) => k === kind) ?? LEAVES[0];
  const build = (k: LeafKind): Condition => {
    const list = LEAVES.find(([x]) => x === k)![2];
    const first = list ? (refs[list][0]?.id ?? "") : "";
    if (k === "step") return { step: 1 };
    if (k === "metric") return { metric: first, op: ">=", value: 0 };
    return { [k]: first } as Condition;
  };
  const target = String((value as Record<string, unknown>)[kind] ?? "");
  return (
    <>
      <select aria-label="What must be true" className="field field-sm !w-auto" value={kind} onChange={(e) => onChange(build(e.target.value as LeafKind))}>
        {LEAVES.filter(([k, , s]) => k === kind || !s || refs[s].length > 0).map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
      {source ? (
        <select
          aria-label="Which one"
          className="field field-sm min-w-[140px] flex-1"
          value={target}
          onChange={(e) => onChange(("metric" in value ? { ...value, metric: e.target.value } : { [kind]: e.target.value }) as Condition)}
        >
          {refs[source].some((r) => r.id === target) ? null : <option value={target}>{target ? `Missing: ${target}` : "Choose one"}</option>}
          {refs[source].map((r) => (
            <option key={r.id} value={r.id}>
              {r.label || r.id}
            </option>
          ))}
        </select>
      ) : null}
      {"step" in value ? (
        <input
          aria-label="Steps"
          type="number"
          min={0}
          className="field field-sm num !w-20"
          value={value.step}
          onChange={(e) => onChange({ step: Math.max(0, Math.round(Number(e.target.value))) })}
        />
      ) : null}
      {"metric" in value ? (
        <>
          <select aria-label="Comparison" className="field field-sm !w-auto" value={value.op} onChange={(e) => onChange({ ...value, op: e.target.value as ">=" })}>
            {[">=", "<=", ">", "<", "=="].map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
          <input
            aria-label="Value"
            type="number"
            step="any"
            className="field field-sm num !w-24"
            value={value.value}
            onChange={(e) => onChange({ ...value, value: Number(e.target.value) })}
          />
        </>
      ) : null}
    </>
  );
}

function Items({ group, onChange, depth }: { group: Group; onChange: (g: Group) => void; depth: number }) {
  const { editable, refs } = useDef();
  const put = (i: number, c: Condition) => onChange({ ...group, items: group.items.map((x, j) => (j === i ? c : x)) });
  return (
    <div className="space-y-2">
      {group.items.length > 1 ? (
        <select
          aria-label="How the conditions combine"
          className="field field-sm !w-auto"
          value={group.mode}
          onChange={(e) => onChange({ ...group, mode: e.target.value as "all" })}
        >
          <option value="all">All of these</option>
          <option value="any">Any of these</option>
        </select>
      ) : null}
      {group.items.map((c, i) => {
        const negated = "not" in c;
        const inner = negated ? c.not : c;
        const wrap = (next: Condition) => put(i, negated ? { not: next } : next);
        return (
          <div key={i} className="flex flex-wrap items-start gap-2">
            <select
              aria-label="Has or has not"
              className="field field-sm !w-auto"
              value={negated ? "not" : "is"}
              onChange={(e) => put(i, e.target.value === "not" ? { not: inner } : inner)}
            >
              <option value="is">The learner has</option>
              <option value="not">The learner has not</option>
            </select>
            {isGroup(inner) ? (
              <div className="min-w-[240px] flex-1 rounded-[10px] bg-surface p-3">
                <Items group={asGroup(inner)} onChange={(g) => wrap(g.mode === "all" ? { all: g.items } : { any: g.items })} depth={depth + 1} />
              </div>
            ) : (
              <Leaf value={inner} onChange={wrap} />
            )}
            {editable ? (
              <button
                type="button"
                className="p-1.5 text-ink-3 hover:text-bad"
                aria-label="Remove this condition"
                onClick={() => onChange({ ...group, items: group.items.filter((_, j) => j !== i) })}
              >
                <X size={15} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        );
      })}
      {editable ? (
        <div className="flex gap-4">
          <button type="button" className="btn btn-link text-[13.5px]" onClick={() => onChange({ ...group, items: [...group.items, { viewed: refs.artifact[0]?.id ?? "" }] })}>
            Add a condition
          </button>
          {group.items.length && depth < 2 ? (
            <button
              type="button"
              className="btn btn-link text-[13.5px]"
              onClick={() =>
                onChange({ ...group, items: [...group.items, { any: [{ viewed: refs.artifact[0]?.id ?? "" }, { viewed: refs.artifact[1]?.id ?? refs.artifact[0]?.id ?? "" }] }] })
              }
            >
              Add a group
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Says in words when something applies, and lets the author build it from menus. */
export function When({ label, path, always, required, hint }: { label: string; path: Path; always: string; required?: boolean; hint?: string }) {
  const { get, set } = useDef();
  const id = useId();
  const group = asGroup(get<Condition>(path));
  return (
    <div role="group" aria-labelledby={id}>
      <p id={id} className="mb-1.5 text-[13px] font-semibold">
        {label}
      </p>
      <div className="well p-3.5">
        {group.items.length === 0 ? <p className="mb-2 text-[14px] text-ink-2">{always}</p> : null}
        <Items group={group} depth={0} onChange={(g) => set(path, g.items.length || required ? fromGroup(g) : undefined)} />
      </div>
      {hint ? <p className="mt-1.5 text-[12.5px] text-ink-3">{hint}</p> : null}
    </div>
  );
}
