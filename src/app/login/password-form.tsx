"use client";

import { useActionState } from "react";
import { signIn } from "@/app/actions";

export function PasswordForm() {
  const [state, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} className="mt-8 space-y-4">
      <div>
        <label htmlFor="email" className="mb-1.5 block text-[13px] font-semibold">
          Work email
        </label>
        <input id="email" name="email" type="email" autoComplete="username" required className="field !min-h-[46px] !rounded-[12px] !text-[17px]" />
      </div>
      <div>
        <label htmlFor="password" className="mb-1.5 block text-[13px] font-semibold">
          Password
        </label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className="field !min-h-[46px] !rounded-[12px] !text-[17px]" />
      </div>
      {state?.error ? (
        <p role="alert" className="text-[13px] text-bad">
          {state.error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="btn btn-primary btn-lg w-full">
        {pending ? "Signing in" : "Sign in"}
      </button>
    </form>
  );
}
