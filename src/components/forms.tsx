"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { saveTrade, deleteTrade } from "@/app/(app)/trades/actions";
import { saveWatch } from "@/app/(app)/watchlist/actions";
import { btn, Field, inputClass } from "@/components/ui";
import type { ActionState } from "@/lib/validation";

const idle: ActionState = { ok: false, message: "" };

function FormMessage({ state }: { state: ActionState }) {
  if (!state.message) return null;
  return (
    <p role="status" className={`text-[13px] ${state.ok ? "text-ok-ink" : "text-loss"}`}>
      {state.message}
    </p>
  );
}

export type TradeDefaults = {
  id?: string;
  itemName?: string;
  type?: "buy" | "sell";
  quantity?: number;
  price?: number;
  priceMode?: "unit" | "total";
  occurredAt?: string; // datetime-local value (TCT)
  counterparty?: string | null;
  note?: string | null;
};

/** Add or edit a trade. With `id` it edits; otherwise it adds a manual trade. */
export function TradeForm({ defaults, knownItems, submitLabel, footer }: { defaults: TradeDefaults; knownItems: string[]; submitLabel: string; footer?: ReactNode }) {
  const [state, action, pending] = useActionState(saveTrade, idle);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok && !defaults.id) formRef.current?.reset();
  }, [state, defaults.id]);
  return (
    <form ref={formRef} action={action} className="flex flex-col gap-3">
      {defaults.id && <input type="hidden" name="id" value={defaults.id} />}
      <Field label="Item">
        <input name="itemName" required list="known-items" defaultValue={defaults.itemName} className={inputClass} placeholder="e.g. Xanax" />
      </Field>
      <datalist id="known-items">
        {knownItems.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Type">
          <select name="type" defaultValue={defaults.type ?? "buy"} className={inputClass}>
            <option value="buy">Buy</option>
            <option value="sell">Sell</option>
          </select>
        </Field>
        <Field label="Quantity">
          <input name="quantity" required inputMode="decimal" defaultValue={defaults.quantity} className={`${inputClass} num`} />
        </Field>
        <Field label="Price">
          <input name="price" required inputMode="decimal" defaultValue={defaults.price} className={`${inputClass} num`} />
        </Field>
        <Field label="Price is">
          <select name="priceMode" defaultValue={defaults.priceMode ?? "unit"} className={inputClass}>
            <option value="unit">Per unit</option>
            <option value="total">Total</option>
          </select>
        </Field>
        <Field label="Trader">
          <input name="counterparty" defaultValue={defaults.counterparty ?? ""} className={inputClass} placeholder="optional" />
        </Field>
        <Field label="Time (TCT)">
          <input name="occurredAt" type="datetime-local" step="1" required defaultValue={defaults.occurredAt} className={`${inputClass} num`} />
        </Field>
      </div>
      <Field label="Note">
        <textarea name="note" rows={2} defaultValue={defaults.note ?? ""} className={`${inputClass} h-auto py-2`} placeholder="optional" />
      </Field>
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={pending} className={btn("primary")}>
          {pending ? "Saving…" : submitLabel}
        </button>
        {footer}
      </div>
      <FormMessage state={state} />
    </form>
  );
}

export function DeleteTradeButton({ id }: { id: string }) {
  return (
    <form
      action={deleteTrade}
      onSubmit={(e) => {
        if (!confirm("Delete this trade? Profit for this item will be recalculated.")) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <button type="submit" className={btn("danger")}>
        Delete
      </button>
    </form>
  );
}

export function WatchForm({
  itemName,
  buyTarget,
  sellTarget,
  alertInApp = true,
  alertEmail = false,
  knownItems,
  fixedItem,
  submitLabel = "Save targets",
}: {
  itemName?: string;
  buyTarget?: number | null;
  sellTarget?: number | null;
  alertInApp?: boolean;
  alertEmail?: boolean;
  knownItems?: string[];
  fixedItem?: boolean;
  submitLabel?: string;
}) {
  const [state, action, pending] = useActionState(saveWatch, idle);
  return (
    <form action={action} className="flex flex-col gap-3">
      {fixedItem ? (
        <input type="hidden" name="itemName" value={itemName} />
      ) : (
        <>
          <Field label="Item">
            <input name="itemName" required list="watch-items" defaultValue={itemName} className={inputClass} placeholder="Search Torn items" />
          </Field>
          <datalist id="watch-items">
            {(knownItems ?? []).map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </>
      )}
      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Buy at or below">
          <input name="buyTarget" inputMode="decimal" defaultValue={buyTarget ?? ""} placeholder="$" className={`${inputClass} num font-semibold text-buy-ink`} />
        </Field>
        <Field label="Sell at or above">
          <input name="sellTarget" inputMode="decimal" defaultValue={sellTarget ?? ""} placeholder="$" className={`${inputClass} num font-semibold text-sell-ink`} />
        </Field>
      </div>
      <label className="flex min-h-7 cursor-pointer items-center gap-2.5 text-[14px]">
        <input type="checkbox" name="alertInApp" defaultChecked={alertInApp} className="size-[18px] accent-[var(--primary)]" />
        Alert me in the app
      </label>
      <label className="flex min-h-7 cursor-pointer items-center gap-2.5 text-[14px]">
        <input type="checkbox" name="alertEmail" defaultChecked={alertEmail} className="size-[18px] accent-[var(--primary)]" />
        Email me when a target is hit <span className="text-[12px] text-faint">(coming soon)</span>
      </label>
      <button type="submit" disabled={pending} className={btn("primary")}>
        {pending ? "Saving…" : submitLabel}
      </button>
      <FormMessage state={state} />
    </form>
  );
}
