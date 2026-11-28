"use client";

import { useActionState } from "react";
import { sendMagicLink, type SignInState } from "./actions";

const initial: SignInState = { status: "idle", message: "" };

export function SignInForm() {
  const [state, action, pending] = useActionState(sendMagicLink, initial);
  return (
    <form action={action} className="flex flex-col gap-5">
      <label className="flex flex-col gap-2 text-[13px] text-muted">
        Email
        <input
          type="email"
          name="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
          className="h-[50px] rounded-[14px] border border-line-strong bg-card px-4 text-[15px] text-text placeholder:text-faint"
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="min-h-[50px] rounded-full bg-primary text-[15px] font-semibold text-primary-ink disabled:opacity-60"
      >
        {pending ? "Sending…" : "Email me a sign-in link"}
      </button>
      {state.status !== "idle" && (
        <p role="status" className={`text-[13.5px] leading-relaxed ${state.status === "error" ? "text-loss" : "text-ok-ink"}`}>
          {state.message}
        </p>
      )}
    </form>
  );
}
