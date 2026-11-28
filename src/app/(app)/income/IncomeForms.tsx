"use client";

import { useActionState } from "react";
import { btn, Field, inputClass } from "@/components/ui";
import type { ActionState } from "@/lib/validation";
import { addCategory, addIncome } from "./actions";

const idle: ActionState = { ok: false, message: "" };
const SWATCHES = ["#e3a73e", "#4fa6a0", "#7fa300", "#e8590c", "#6a55d8", "#d4537e", "#378add", "#888780"];

function Msg({ s }: { s: ActionState }) {
  return s.message ? <p role="status" className={`text-[13px] ${s.ok ? "text-ok-ink" : "text-loss"}`}>{s.message}</p> : null;
}

export function AddIncomeForm({ categories, now }: { categories: { id: string; name: string }[]; now: string }) {
  const [state, action, pending] = useActionState(addIncome, idle);
  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Amount">
          <input name="amount" required inputMode="decimal" placeholder="50,000" className={`${inputClass} num`} />
        </Field>
        <Field label="Category">
          <select name="categoryId" defaultValue="" className={inputClass}>
            <option value="">Uncategorized</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Source">
        <input name="source" required placeholder="Who or what it came from" className={inputClass} />
      </Field>
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Time (TCT)">
          <input name="occurredAt" type="datetime-local" required defaultValue={now} className={`${inputClass} num`} />
        </Field>
        <Field label="Note">
          <input name="note" placeholder="optional" className={inputClass} />
        </Field>
      </div>
      <button type="submit" disabled={pending} className={btn("primary")}>
        {pending ? "Adding…" : "Add income"}
      </button>
      <Msg s={state} />
    </form>
  );
}

export function AddCategoryForm() {
  const [state, action, pending] = useActionState(addCategory, idle);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <Field label="New category">
        <input name="name" required placeholder="e.g. Giveaways" className={`${inputClass} w-44`} />
      </Field>
      <fieldset className="flex items-center gap-1.5 pb-2">
        <legend className="sr-only">Colour</legend>
        {SWATCHES.map((c, i) => (
          <label key={c} className="cursor-pointer">
            <input type="radio" name="color" value={c} defaultChecked={i === 0} className="peer sr-only" />
            <span className="block size-6 rounded-full ring-offset-2 ring-offset-card peer-checked:ring-2 peer-checked:ring-text" style={{ background: c }} />
            <span className="sr-only">{c}</span>
          </label>
        ))}
      </fieldset>
      <button type="submit" disabled={pending} className={btn("outline", "sm")}>
        Add
      </button>
      <Msg s={state} />
    </form>
  );
}
