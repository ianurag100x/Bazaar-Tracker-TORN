"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { encryptKey } from "@/lib/crypto";
import { isValidTimeZone, mapLegacyBackup } from "@/lib/domain/legacy";
import { parseLog } from "@/lib/domain/parser";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { TornApiError, tornFetch } from "@/lib/torn/client";
import { draftToRow, insertDrafts, syncUser } from "@/lib/torn/sync";
import { formObject, uuidSchema, type ActionState } from "@/lib/validation";

const keySchema = z.string().trim().regex(/^[A-Za-z0-9]{16}$/, "A Torn API key is 16 letters and numbers.");

/** Validate the key with Torn (must be Full access for logs), store it encrypted, run a first sync. */
export async function saveTornKey(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = keySchema.safeParse(fd.get("key"));
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  const key = parsed.data;
  let profile: { id: number; name: string };
  try {
    profile = (await tornFetch<{ profile: { id: number; name: string } }>("/user/basic", key)).profile;
    await tornFetch("/user/log", key, { limit: 1 }); // proves Full access
  } catch (err) {
    return { ok: false, message: err instanceof TornApiError ? err.info.message : "Couldn't reach the Torn API. Try again in a minute." };
  }

  const admin = createAdminClient();
  const enc = encryptKey(key);
  const { error } = await admin.from("torn_connections").upsert({
    user_id: user.id,
    key_cipher: enc.cipher,
    key_iv: enc.iv,
    key_tag: enc.tag,
    key_last4: enc.last4,
    status: "ok",
    last_error: null,
  });
  if (error) return { ok: false, message: `Couldn't save the key: ${error.message}` };
  await admin.from("profiles").update({ torn_player_id: profile.id, torn_name: profile.name }).eq("id", user.id);

  const first = await syncUser(user.id, admin);
  revalidatePath("/", "layout");
  return { ok: first.status !== "error", message: `Connected as ${profile.name}. ${first.message}.` };
}

export async function removeTornKey(): Promise<void> {
  const user = await requireUser();
  await createAdminClient().from("torn_connections").delete().eq("user_id", user.id);
  revalidatePath("/", "layout");
}

export async function syncNow(): Promise<void> {
  const user = await requireUser();
  await syncUser(user.id, createAdminClient());
  revalidatePath("/", "layout");
}

export async function setSyncOptions(fd: FormData): Promise<void> {
  const user = await requireUser();
  const v = z
    .object({ interval: z.coerce.number().pipe(z.union([z.literal(5), z.literal(15), z.literal(30), z.literal(60)])), paused: z.enum(["true", "false"]) })
    .safeParse(formObject(fd));
  if (!v.success) return;
  const supabase = await createClient();
  await supabase.from("torn_connections").update({ sync_interval_minutes: v.data.interval, paused: v.data.paused === "true" }).eq("user_id", user.id);
  revalidatePath("/sync");
}

export type PastePreview = ActionState & {
  rows: { line: number; raw: string; status: "new" | "stored" | "bad"; text: string; type?: "buy" | "sell" }[];
  importable: number;
};

/** Parse pasted log text and mark which lines are new, already stored, or unreadable. */
export async function previewPaste(_prev: PastePreview, fd: FormData): Promise<PastePreview> {
  await requireUser();
  const text = String(fd.get("text") ?? "");
  if (!text.trim()) return { ok: false, message: "Paste some Torn log lines first.", rows: [], importable: 0 };
  if (text.length > 500_000) return { ok: false, message: "That's too much at once — paste up to about 5,000 lines.", rows: [], importable: 0 };
  const parsed = parseLog(text, new Date());
  const keys = parsed.flatMap((p) => (p.ok ? [p.trade.dedupeKey] : []));
  const supabase = await createClient();
  const stored = new Set<string>();
  for (let i = 0; i < keys.length; i += 300) {
    const { data } = await supabase.from("transactions").select("dedupe_key").in("dedupe_key", keys.slice(i, i + 300));
    for (const r of data ?? []) if (r.dedupe_key) stored.add(r.dedupe_key);
  }
  const rows = parsed.map((p) =>
    p.ok
      ? {
          line: p.line,
          raw: p.raw,
          status: stored.has(p.trade.dedupeKey) ? ("stored" as const) : ("new" as const),
          type: p.trade.type,
          text: `${p.trade.itemName} · ${p.trade.quantity.toLocaleString("en-US")} × $${Math.round(p.trade.unitPrice).toLocaleString("en-US")}${p.trade.fees ? ` · $${p.trade.fees.toLocaleString("en-US")} fees` : ""}${p.trade.counterparty ? ` · ${p.trade.counterparty}` : ""} · ${p.trade.occurredAt.slice(5, 16).replace("T", " ")} TCT`,
        }
      : { line: p.line, raw: p.raw, status: "bad" as const, text: p.reason },
  );
  const importable = rows.filter((r) => r.status === "new").length;
  return { ok: true, message: "", rows, importable };
}

export async function importPaste(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const text = String(fd.get("text") ?? "");
  const drafts = parseLog(text, new Date()).flatMap((p) => (p.ok ? [p.trade] : []));
  if (drafts.length === 0) return { ok: false, message: "No readable trade lines to import." };
  const supabase = await createClient();
  try {
    const inserted = await insertDrafts(supabase, user.id, drafts.map(draftToRow));
    revalidatePath("/", "layout");
    return { ok: true, message: `Imported ${inserted} new trade${inserted === 1 ? "" : "s"}${drafts.length > inserted ? ` · ${drafts.length - inserted} already stored` : ""}.` };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Import failed." };
  }
}

/** Import the old tracker's JSON backup. Original ids are kept, so re-importing is safe. */
export async function importLegacy(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choose the backup .json file first." };
  const timeZone = String(fd.get("timeZone") ?? "UTC").trim() || "UTC";
  if (!isValidTimeZone(timeZone)) return { ok: false, message: `"${timeZone}" isn't a time zone. Pick one from the list, e.g. Asia/Kolkata or America/New_York.` };
  let mapped;
  try {
    mapped = mapLegacyBackup(JSON.parse(await file.text()), { timeZone });
  } catch (err) {
    return { ok: false, message: err instanceof SyntaxError ? "That file isn't valid JSON." : err instanceof Error ? err.message : "Couldn't read the backup." };
  }
  const supabase = await createClient();
  if (mapped.categories.length) {
    const { error } = await supabase.from("income_categories").upsert(mapped.categories.map((c) => ({ ...c, user_id: user.id })), { onConflict: "id", ignoreDuplicates: true });
    if (error) return { ok: false, message: `Categories failed: ${error.message}` };
  }
  let inserted = 0;
  try {
    inserted = await insertDrafts(supabase, user.id, mapped.transactions.map((t) => ({ ...draftToRow(t), id: t.id })));
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Trades failed." };
  }
  if (mapped.income.length) {
    const { error } = await supabase.from("income").upsert(
      mapped.income.map((e) => ({ id: e.id, user_id: user.id, amount: e.amount, category_id: e.categoryId, source: e.source, note: e.note, occurred_at: e.occurredAt })),
      { onConflict: "id", ignoreDuplicates: true },
    );
    if (error) return { ok: false, message: `Income failed: ${error.message}` };
  }
  if (mapped.taxRate > 0) {
    const { data: me } = await supabase.from("profiles").select("tax_rate").eq("id", user.id).maybeSingle();
    if (me && Number(me.tax_rate) === 0) await supabase.from("profiles").update({ tax_rate: mapped.taxRate }).eq("id", user.id);
  }
  revalidatePath("/", "layout");
  const extra = [
    mapped.transactions.length > inserted ? `${mapped.transactions.length - inserted} already here` : null,
    mapped.skipped ? `${mapped.skipped} unreadable rows skipped` : null,
  ].filter(Boolean);
  return { ok: true, message: `Imported ${inserted} trades, ${mapped.income.length} income entries and ${mapped.categories.length} categories${extra.length ? ` (${extra.join(", ")})` : ""}.` };
}

export async function resolveReview(fd: FormData): Promise<void> {
  await requireUser();
  const id = uuidSchema.safeParse(fd.get("id"));
  if (!id.success) return;
  const supabase = await createClient();
  await supabase.from("sync_review").update({ resolved_at: new Date().toISOString() }).eq("id", id.data);
  revalidatePath("/", "layout");
}
