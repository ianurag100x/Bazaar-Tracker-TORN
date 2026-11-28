"use client";

import { useTheme } from "next-themes";
import { useActionState, useSyncExternalStore } from "react";
import { btn, Field, inputClass } from "@/components/ui";
import type { ActionState } from "@/lib/validation";
import { inviteFriend, saveSettings } from "./actions";

const idle: ActionState = { ok: false, message: "" };

function Msg({ s }: { s: ActionState }) {
  return s.message ? <p role="status" className={`text-[13px] ${s.ok ? "text-ok-ink" : "text-loss"}`}>{s.message}</p> : null;
}

export function ProfileForm({ displayName, tornName, taxPct, monthlyGoal }: { displayName: string; tornName: string; taxPct: number; monthlyGoal: number | null }) {
  const [state, action, pending] = useActionState(saveSettings, idle);
  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Display name">
          <input name="displayName" defaultValue={displayName} className={inputClass} />
        </Field>
        <Field label="Torn name" hint="Filled in when you connect your API key">
          <input name="tornName" defaultValue={tornName} className={inputClass} />
        </Field>
        <Field label="Sell tax / fees (%)" hint="Leave at 0 — item-market fees are already taken from the log totals">
          <input name="taxPct" inputMode="decimal" defaultValue={taxPct} className={`${inputClass} num`} />
        </Field>
        <Field label="Monthly profit goal" hint="Shown on the dashboard with your pace">
          <input name="monthlyGoal" inputMode="decimal" defaultValue={monthlyGoal ?? ""} placeholder="$" className={`${inputClass} num`} />
        </Field>
      </div>
      <button type="submit" disabled={pending} className={`${btn("primary")} self-start`}>
        {pending ? "Saving…" : "Save settings"}
      </button>
      <Msg s={state} />
    </form>
  );
}

export function InviteForm() {
  const [state, action, pending] = useActionState(inviteFriend, idle);
  return (
    <form action={action} className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Friend's email">
          <input name="email" type="email" required placeholder="friend@example.com" className={`${inputClass} w-64`} />
        </Field>
        <button type="submit" disabled={pending} className={btn("primary")}>
          {pending ? "Sending…" : "Send invite"}
        </button>
      </div>
      <Msg s={state} />
    </form>
  );
}

const subscribe = () => () => {};

export function ThemeSelect() {
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  return (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="sr-only">Theme</legend>
      {[
        ["system", "Follow device"],
        ["light", "Light · Greenback"],
        ["dark", "Dark · Midnight"],
      ].map(([value, label]) => (
        <label key={value} className="cursor-pointer">
          <input type="radio" name="theme" value={value} checked={mounted && theme === value} onChange={() => setTheme(value)} className="peer sr-only" />
          <span className="flex min-h-[40px] items-center rounded-full border border-line-strong px-4 text-[13.5px] peer-checked:border-transparent peer-checked:bg-primary peer-checked:font-semibold peer-checked:text-primary-ink">
            {label}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
