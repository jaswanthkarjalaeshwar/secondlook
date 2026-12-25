"use client";

import { useActionState } from "react";
import { acceptLink } from "@/app/actions";
import { Field } from "@/components/ui/basics";

export function JoinForm({ token, email, min }: { token: string; email: string; min: number }) {
  const [state, action, pending] = useActionState(acceptLink, null);
  const big = "field !min-h-[46px] !rounded-[12px] !text-[17px]";
  return (
    <form action={action} className="mt-8 space-y-4">
      <input type="hidden" name="token" value={token} />
      <Field id="join-email" label="Work email">
        <input id="join-email" type="email" autoComplete="username" value={email} readOnly className={`${big} !text-ink-2`} />
      </Field>
      <Field id="join-password" label="New password" hint={`At least ${min} characters. A few unrelated words work well.`}>
        <input id="join-password" name="password" type="password" autoComplete="new-password" minLength={min} required aria-describedby="join-password-hint" className={big} />
      </Field>
      <Field id="join-again" label="The same password again">
        <input id="join-again" name="again" type="password" autoComplete="new-password" minLength={min} required className={big} />
      </Field>
      {state?.error ? (
        <p role="alert" className="text-[14px] text-bad">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="btn btn-primary btn-lg w-full">
        {pending ? "Saving" : "Save and sign in"}
      </button>
    </form>
  );
}
