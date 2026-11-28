"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { firstIssue, formObject, tradeFormSchema, uuidSchema, type ActionState } from "@/lib/validation";

/** Add (no id) or edit (id) a trade. Runs as the user, so RLS limits it to their own rows. */
export async function saveTrade(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = tradeFormSchema.safeParse(formObject(fd));
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const t = parsed.data;
  const row = {
    item_name: t.itemName,
    item_key: t.itemKey,
    type: t.type,
    quantity: t.quantity,
    unit_price: t.unitPrice,
    total_price: t.totalPrice,
    occurred_at: t.occurredAt,
    counterparty: t.counterparty,
    note: t.note,
  };
  const supabase = await createClient();
  const rawId = fd.get("id");
  if (rawId) {
    const id = uuidSchema.safeParse(rawId);
    if (!id.success) return { ok: false, message: "That trade no longer exists." };
    const { error, count } = await supabase.from("transactions").update(row, { count: "exact" }).eq("id", id.data);
    if (error) return { ok: false, message: `Couldn't save: ${error.message}` };
    if (!count) return { ok: false, message: "That trade no longer exists." };
  } else {
    const { error } = await supabase.from("transactions").insert({ ...row, user_id: user.id, source: "manual" });
    if (error) return { ok: false, message: `Couldn't add: ${error.message}` };
  }
  revalidatePath("/", "layout");
  return { ok: true, message: rawId ? "Saved. Profit was recalculated for this item." : `Added ${t.type} of ${t.quantity.toLocaleString("en-US")} × ${t.itemName}.` };
}

export async function deleteTrade(fd: FormData): Promise<void> {
  await requireUser();
  const id = uuidSchema.safeParse(fd.get("id"));
  if (id.success) {
    const supabase = await createClient();
    await supabase.from("transactions").delete().eq("id", id.data);
    revalidatePath("/", "layout");
  }
  redirect("/trades");
}

/**
 * "Already owned": record a buy at the sale price just before an unmatched sell, so the sale
 * stops showing as unmatched without counting its proceeds as profit.
 */
export async function markAlreadyOwned(fd: FormData): Promise<void> {
  const user = await requireUser();
  const parsed = z.object({ sellId: uuidSchema, quantity: z.coerce.number().positive() }).safeParse(formObject(fd));
  if (!parsed.success) return;
  const supabase = await createClient();
  const { data: sell } = await supabase.from("transactions").select("*").eq("id", parsed.data.sellId).eq("type", "sell").maybeSingle();
  if (!sell) return;
  const unit = Number(sell.unit_price);
  await supabase.from("transactions").insert({
    user_id: user.id,
    item_name: sell.item_name,
    item_key: sell.item_key,
    torn_item_id: sell.torn_item_id,
    type: "buy",
    quantity: parsed.data.quantity,
    unit_price: unit,
    total_price: unit * parsed.data.quantity,
    occurred_at: new Date(Date.parse(sell.occurred_at) - 1000).toISOString(),
    source: "manual",
    note: "Already owned — matched at the sale price, so no profit is counted",
  });
  revalidatePath("/", "layout");
}
