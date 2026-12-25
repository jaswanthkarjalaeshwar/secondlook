"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Check, Copy, Pencil, Pin, Plus, Search, Trash2 } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { keepPrompt, removePrompt, togglePromptPin } from "@/app/actions";
import type { SavedPrompt } from "@/server/prompts/service";
import { PROMPT_LIMITS, STARTER_PROMPTS } from "@/server/prompts/starters";
import { Empty, Field, Section } from "./ui/basics";
import { ask } from "@/components/ui/confirm";
import { Sheet } from "@/components/ui/sheet";

type Draft = { id?: string; title: string; body: string };

export function PromptLibrary({ initial }: { initial: SavedPrompt[] }) {
  const [prompts, setPrompts] = useState(initial);
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return prompts.filter((p) => words.every((w) => `${p.title} ${p.body}`.toLowerCase().includes(w)));
  }, [prompts, q]);
  const missing = STARTER_PROMPTS.filter((s) => !prompts.some((p) => p.body === s.body));

  const save = (d: Draft, done?: () => void) =>
    start(async () => {
      const r = await keepPrompt(d);
      if (r.ok && r.data) setPrompts(r.data.prompts);
      setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "Saved.") : r.error });
      if (r.ok) done?.();
    });
  const pin = (p: SavedPrompt) => {
    const next = !p.pinned;
    setPrompts((all) => [...all.map((x) => (x.id === p.id ? { ...x, pinned: next } : x))].sort((a, b) => Number(b.pinned) - Number(a.pinned)));
    start(async () => {
      const r = await togglePromptPin(p.id, next);
      if (!r.ok) setMsg({ ok: false, text: r.error });
    });
  };
  const remove = async (p: SavedPrompt) => {
    if (!(await ask({ title: `Delete "${p.title}"?`, body: "It is removed from your saved prompts. Sessions where you used it do not change.", action: "Delete" }))) return;
    start(async () => {
      const r = await removePrompt(p.id);
      if (r.ok) setPrompts((all) => all.filter((x) => x.id !== p.id));
      setMsg({ ok: r.ok, text: r.ok ? (r.message ?? "Deleted.") : r.error });
    });
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="relative min-w-[200px] flex-1">
          <span className="sr-only">Search your prompts</span>
          <Search size={16} className="pointer-events-none absolute left-3 top-[11px] text-ink-3" aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your prompts" className="field search-field" />
        </label>
        <button type="button" className="btn btn-primary" onClick={() => setDraft({ title: "", body: "" })}>
          <Plus size={16} aria-hidden="true" />
          New prompt
        </button>
      </div>
      {msg ? (
        <p role={msg.ok ? "status" : "alert"} className={`mb-3 px-1 text-[14px] ${msg.ok ? "text-good" : "text-bad"}`}>
          {msg.text}
        </p>
      ) : null}

      {shown.length ? (
        <ul className="grid gap-3 md:grid-cols-2" aria-label="Your prompts">
          {shown.map((p) => (
            <li key={p.id} className="panel flex flex-col p-5">
              <div className="flex items-start justify-between gap-2">
                <h2 className="title-3 min-w-0 pt-1">{p.title}</h2>
                <button
                  type="button"
                  className={`btn btn-quiet btn-icon btn-sm ${p.pinned ? "!text-primary" : ""}`}
                  aria-pressed={p.pinned}
                  aria-label={p.pinned ? `Unpin ${p.title}` : `Pin ${p.title}`}
                  title={p.pinned ? "Unpin" : "Pin to the top"}
                  onClick={() => pin(p)}
                >
                  <Pin size={16} fill={p.pinned ? "currentColor" : "none"} aria-hidden="true" />
                </button>
              </div>
              <p className="mt-1 line-clamp-5 flex-1 whitespace-pre-wrap text-ink-2">{p.body}</p>
              <div className="mt-4 flex items-center gap-1">
                <span className="num mr-auto text-[13px] text-ink-3">{p.uses ? `Used ${p.uses} ${p.uses === 1 ? "time" : "times"}` : "Not used yet"}</span>
                <button
                  type="button"
                  className="btn btn-quiet btn-icon btn-sm"
                  aria-label={`Copy ${p.title}`}
                  title="Copy"
                  onClick={() =>
                    navigator.clipboard.writeText(p.body).then(
                      () => {
                        setCopied(p.id);
                        setTimeout(() => setCopied(null), 1600);
                      },
                      () => setMsg({ ok: false, text: "This browser did not allow copying." }),
                    )
                  }
                >
                  {copied === p.id ? <Check size={16} className="text-good" aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  className="btn btn-quiet btn-icon btn-sm"
                  aria-label={`Edit ${p.title}`}
                  title="Edit"
                  onClick={() => setDraft({ id: p.id, title: p.title, body: p.body })}
                >
                  <Pencil size={16} aria-hidden="true" />
                </button>
                <button type="button" className="btn btn-quiet btn-icon btn-sm" aria-label={`Delete ${p.title}`} title="Delete" disabled={pending} onClick={() => remove(p)}>
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : prompts.length ? (
        <Empty title="No prompt matches">Try fewer words, or clear the search.</Empty>
      ) : (
        <Empty title="No saved prompts yet">Write one, add a suggestion below, or choose Save on any question you ask in a session.</Empty>
      )}

      {missing.length ? (
        <Section title="Suggestions" description="Each one asks for evidence, scope or limits. Add the ones you want to keep and change the wording freely.">
          <ul className="panel rows">
            {missing.map((s) => (
              <li key={s.title} className="flex items-center gap-4 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{s.title}</p>
                  <p className="text-[14px] text-ink-2">{s.body}</p>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" disabled={pending} aria-label={`Add ${s.title}`} onClick={() => save(s)}>
                  Add
                </button>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Dialog.Root open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <Dialog.Portal>
          <Dialog.Overlay className="scrim" />
          <Sheet className="sheet top-[12vh] w-[min(560px,calc(100vw-32px))] p-6" aria-describedby={undefined}>
            <Dialog.Title className="title-2">{draft?.id ? "Edit prompt" : "New prompt"}</Dialog.Title>
            {draft ? (
              <form
                className="mt-5 space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  save(draft, () => setDraft(null));
                }}
              >
                <Field id="pr-body" label="Prompt" hint={`${draft.body.length.toLocaleString("en-US")} of ${PROMPT_LIMITS.body.toLocaleString("en-US")} characters`}>
                  <textarea
                    id="pr-body"
                    rows={6}
                    required
                    maxLength={PROMPT_LIMITS.body}
                    className="field"
                    value={draft.body}
                    placeholder="What would you ask an AI coworker before trusting its answer?"
                    onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                  />
                </Field>
                <Field id="pr-title" label="Name" hint="Optional. Without one, the first line is used.">
                  <input id="pr-title" className="field" maxLength={PROMPT_LIMITS.title} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
                </Field>
                {msg && !msg.ok ? (
                  <p role="alert" className="text-[14px] text-bad">
                    {msg.text}
                  </p>
                ) : null}
                <div className="flex justify-end gap-2">
                  <Dialog.Close className="btn btn-secondary">Cancel</Dialog.Close>
                  <button type="submit" className="btn btn-primary" disabled={pending || !draft.body.trim()}>
                    Save prompt
                  </button>
                </div>
              </form>
            ) : null}
          </Sheet>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
