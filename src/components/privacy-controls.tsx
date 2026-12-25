"use client";

import { useState, useTransition } from "react";
import { exportMyData, forgetMemory } from "@/app/actions";
import { ask } from "@/components/ui/confirm";

export function PrivacyControls({ notes, conversationTurns }: { notes: number; conversationTurns: number }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const hasMemory = notes > 0 || conversationTurns > 0;
  const turns = `${conversationTurns} stored conversation ${conversationTurns === 1 ? "turn" : "turns"}`;
  return (
    <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-5">
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await exportMyData();
            if (!r.ok || !r.data) return setMsg(r.ok ? "Nothing to export." : r.error);
            const url = URL.createObjectURL(new Blob([r.data], { type: "application/json" }));
            const a = Object.assign(document.createElement("a"), { href: url, download: "secondlook-my-data.json" });
            a.click();
            URL.revokeObjectURL(url);
            setMsg("Your data was downloaded as a JSON file.");
          })
        }
      >
        Download my data
      </button>
      <button
        type="button"
        className="btn btn-danger btn-sm"
        disabled={pending || !hasMemory}
        onClick={async () => {
          if (
            await ask({
              title: `Clear your coaching notes and ${turns}?`,
              body: "Your results and replays are kept. Only the notes and chat transcripts are removed.",
              action: "Clear",
            })
          )
            start(async () => {
              const r = await forgetMemory();
              setMsg(r.ok ? (r.message ?? "Cleared.") : r.error);
            });
        }}
      >
        Clear notes and conversations
      </button>
      {msg ? (
        <p role="status" className="text-[14px] text-ink-2">
          {msg}
        </p>
      ) : null}
    </div>
  );
}
