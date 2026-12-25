"use client";

import { useActionState, useState, useTransition } from "react";
import { endOtherSessions, updatePassword } from "@/app/actions";
import { Field } from "./ui/basics";

export function PasswordSettings({ hasPassword, demo, min }: { hasPassword: boolean; demo: boolean; min: number }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(updatePassword, null);
  return (
    <div className="px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] font-medium">Password</p>
          <p className="text-[13.5px] text-ink-3">
            {hasPassword
              ? `At least ${min} characters.`
              : demo
                ? "You entered without a password. This is a demonstration account."
                : "No password is set. Ask your administrator for a sign-in link."}
          </p>
        </div>
        {hasPassword ? (
          <button type="button" className="btn btn-secondary btn-sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? "Cancel" : "Change password"}
          </button>
        ) : null}
      </div>
      {open ? (
        <form action={action} className="mt-5 grid max-w-[380px] gap-4 pb-2">
          <Field id="pw-current" label="Current password">
            <input id="pw-current" name="current" type="password" autoComplete="current-password" required className="field" />
          </Field>
          <Field id="pw-next" label="New password">
            <input id="pw-next" name="next" type="password" autoComplete="new-password" minLength={min} required className="field" />
          </Field>
          <Field id="pw-again" label="New password again">
            <input id="pw-again" name="again" type="password" autoComplete="new-password" minLength={min} required className="field" />
          </Field>
          <button type="submit" className="btn btn-primary justify-self-start" disabled={pending}>
            {pending ? "Saving" : "Save password"}
          </button>
        </form>
      ) : null}
      {state ? (
        <p role={state.ok ? "status" : "alert"} className={`mt-3 text-[14px] ${state.ok ? "text-good" : "text-bad"}`}>
          {state.ok ? state.message : state.error}
        </p>
      ) : null}
    </div>
  );
}

export function SessionSettings({ sessions }: { sessions: number }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const others = Math.max(0, sessions - 1);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <div>
        <p className="text-[15px] font-medium">Signed-in devices</p>
        <p className="text-[13.5px] text-ink-3" role="status">
          {msg ?? (others ? `This device and ${others} ${others === 1 ? "other" : "others"}.` : "Only this device.")}
        </p>
      </div>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={pending || others === 0}
        onClick={() =>
          start(async () => {
            const r = await endOtherSessions();
            setMsg(r.ok ? (r.message ?? "Done.") : r.error);
          })
        }
      >
        Sign out other devices
      </button>
    </div>
  );
}
