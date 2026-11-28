"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { itemKey } from "@/lib/domain/itemKey";
import { createClient } from "@/lib/supabase/server";
import { firstIssue, formObject, uuidSchema, type ActionState } from "@/lib/validation";

const money = z
  .string()
  .optional()
  .transform((v, ctx) => {
    const s = (v ?? "").replace(/[$,\s]/g, "");
    if (s === "") return null;
    const n = Number(s);
    if (!Number.isFinite(n) || n < 0) {
      ctx.addIssue({ code: "custom", message: "Targets must be positive amounts" });
      return z.NEVER;
    }
    return n;
  });

const watchSchema = z
  .object({
    itemName: z.string().trim().min(1, "Pick an item").max(100),
    buyTarget: money,
    sellTarget: money,
    alertInApp: z.string().optional(),
    alertEmail: z.string().optional(),
  })
  .refine((v) => v.buyTarget === null || v.sellTarget === null || v.buyTarget < v.sellTarget, {
    message: "The buy target should be below the sell target",
  });

/** Create or update the watch entry for an item (one per item). */
export async function saveWatch(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = watchSchema.safeParse(formObject(fd));
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const v = parsed.data;
  const key = itemKey(v.itemName);
  const supabase = await createClient();
  const { data: item } = await supabase.from("items").select("torn_item_id, name").eq("item_key", key).maybeSingle();
  const { error } = await supabase.from("watchlist").upsert(
    {
      user_id: user.id,
      item_name: item?.name ?? v.itemName,
      item_key: key,
      torn_item_id: item?.torn_item_id ?? null,
      buy_target: v.buyTarget,
      sell_target: v.sellTarget,
      alert_in_app: v.alertInApp === "on",
      alert_email: v.alertEmail === "on",
    },
    { onConflict: "user_id,item_key" },
  );
  if (error) return { ok: false, message: `Couldn't save: ${error.message}` };
  revalidatePath("/", "layout");
  return { ok: true, message: "Targets saved." };
}

export async function removeWatch(fd: FormData): Promise<void> {
  await requireUser();
  const id = uuidSchema.safeParse(fd.get("id"));
  if (!id.success) return;
  const supabase = await createClient();
  await supabase.from("watchlist").delete().eq("id", id.data);
  revalidatePath("/", "layout");
}

export async function snoozeWatch(fd: FormData): Promise<void> {
  await requireUser();
  const id = uuidSchema.safeParse(fd.get("id"));
  if (!id.success) return;
  const supabase = await createClient();
  await supabase
    .from("watchlist")
    .update({ snoozed_until: new Date(Date.now() + 3_600_000).toISOString() })
    .eq("id", id.data);
  revalidatePath("/", "layout");
}

export async function markAlertsRead(): Promise<void> {
  await requireUser();
  const supabase = await createClient();
  await supabase.from("alerts").update({ read_at: new Date().toISOString() }).is("read_at", null);
  revalidatePath("/", "layout");
}
