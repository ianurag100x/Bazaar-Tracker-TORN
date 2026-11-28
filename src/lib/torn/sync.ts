import "server-only";
import { decryptKey } from "@/lib/crypto";
import { fetchAll } from "@/lib/data/fetchAll";
import { suffixDuplicateKeys } from "@/lib/domain/dedupe";
import { itemKey } from "@/lib/domain/itemKey";
import { mapTornLog, pickTradeLogTypes, type TradeLogType } from "@/lib/domain/tornLog";
import type { DraftTrade } from "@/lib/domain/types";
import { watchSignal } from "@/lib/domain/watch";
import type { AdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { TornApiError, tornFetch } from "./client";
import { collectLogs, firstSyncFrom, nextCursor, type CursorState, type LogPage } from "./logCursor";

const LIMIT = 100;
const MAX_PAGES = 20;
const ITEMS_TTL_MS = 60 * 60_000;
const LOGTYPES_TTL_MS = 7 * 24 * 60 * 60_000;
const CLAIM_MS = 45_000;

export type SyncSummary = { status: "ok" | "warning" | "error" | "skipped"; newTrades: number; duplicates: number; unparsed: number; message: string };

type ItemsResponse = { items: { id: number; name: string; type?: string; value?: { market_price?: number | null } }[] };

async function getMeta<T>(admin: AdminClient, key: string): Promise<{ value: T; updatedAt: number } | null> {
  const { data } = await admin.from("torn_meta").select("value, updated_at").eq("key", key).maybeSingle();
  return data ? { value: data.value as T, updatedAt: Date.parse(data.updated_at) } : null;
}
async function setMeta(admin: AdminClient, key: string, value: Json) {
  await admin.from("torn_meta").upsert({ key, value, updated_at: new Date().toISOString() });
}

/** Trade log type ids, looked up by title and cached for a week (shared by all users). */
async function tradeLogTypes(admin: AdminClient, key: string): Promise<TradeLogType[]> {
  const cached = await getMeta<TradeLogType[]>(admin, "trade_log_types");
  if (cached && cached.value.length > 0 && Date.now() - cached.updatedAt < LOGTYPES_TTL_MS) return cached.value;
  const res = await tornFetch<{ logtypes: { id: number; title: string }[] }>("/torn/logtypes", key);
  const picked = pickTradeLogTypes(res.logtypes ?? []);
  if (picked.length === 0) throw new Error("Couldn't find the bazaar / item market trade log types in Torn's log type list.");
  await setMeta(admin, "trade_log_types", picked as unknown as Json);
  return picked;
}

/** Refresh the shared item catalog at most hourly. Returns id → name. */
async function refreshItems(admin: AdminClient, key: string): Promise<Record<number, string>> {
  const meta = await getMeta<string>(admin, "items_refreshed_at");
  if (!meta || Date.now() - meta.updatedAt > ITEMS_TTL_MS) {
    const res = await tornFetch<ItemsResponse>("/torn/items", key);
    const rows = (res.items ?? []).map((it) => ({
      torn_item_id: it.id,
      name: it.name,
      item_key: itemKey(it.name),
      type: it.type ?? null,
      market_price: it.value?.market_price ?? null,
      updated_at: new Date().toISOString(),
    }));
    for (let i = 0; i < rows.length; i += 500) await admin.from("items").upsert(rows.slice(i, i + 500));
    await setMeta(admin, "items_refreshed_at", new Date().toISOString());
  }
  const names: Record<number, string> = {};
  for (let from = 0; ; from += 1000) {
    const { data } = await admin.from("items").select("torn_item_id, name").order("torn_item_id").range(from, from + 999);
    for (const r of data ?? []) names[r.torn_item_id] = r.name;
    if (!data || data.length < 1000) break;
  }
  return names;
}

/** Hourly price snapshots (one per item per hour, shared) for items this user trades or watches. */
async function snapshotPrices(admin: AdminClient, userId: string) {
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const [{ data: tx }, { data: watch }] = await Promise.all([
    fetchAll<{ item_key: string }>((a, b) => admin.from("transactions").select("item_key").eq("user_id", userId).gte("occurred_at", since).order("id").range(a, b)).then((data) => ({ data })),
    admin.from("watchlist").select("item_key").eq("user_id", userId),
  ]);
  const keys = [...new Set([...(tx ?? []), ...(watch ?? [])].map((r) => r.item_key))];
  if (keys.length === 0) return;
  const hour = new Date();
  hour.setUTCMinutes(0, 0, 0);
  for (let i = 0; i < keys.length; i += 200) {
    const { data: items } = await admin.from("items").select("torn_item_id, market_price").in("item_key", keys.slice(i, i + 200));
    const rows = (items ?? [])
      .filter((it) => it.market_price !== null && Number(it.market_price) > 0)
      .map((it) => ({ torn_item_id: it.torn_item_id, captured_at: hour.toISOString(), market_price: Number(it.market_price) }));
    if (rows.length) await admin.from("item_prices").upsert(rows, { onConflict: "torn_item_id,captured_at", ignoreDuplicates: true });
  }
}

function toRow(t: DraftTrade) {
  return {
    item_name: t.itemName,
    item_key: t.itemKey,
    torn_item_id: t.tornItemId ?? null,
    type: t.type,
    quantity: t.quantity,
    unit_price: t.unitPrice,
    total_price: t.totalPrice,
    fees: t.fees,
    occurred_at: t.occurredAt,
    source: t.source,
    counterparty: t.counterparty ?? null,
    note: t.note ?? null,
    torn_log_id: t.tornLogId ?? null,
    dedupe_key: t.dedupeKey,
  };
}

/** Insert drafts through insert_trades() in chunks; returns how many were new. */
export async function insertDrafts(client: Pick<AdminClient, "rpc">, userId: string, rows: ReturnType<typeof toRow>[] | (ReturnType<typeof toRow> & { id: string })[]): Promise<number> {
  let inserted = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const { data, error } = await client.rpc("insert_trades", { p_user: userId, p_rows: rows.slice(i, i + 500) as unknown as Json });
    if (error) throw new Error(`Saving trades failed: ${error.message}`);
    inserted += Number(data ?? 0);
  }
  return inserted;
}
export { toRow as draftToRow };

/** Create in-app alerts when a watched item moves into a buy/sell window (once per window). */
async function evaluateAlerts(admin: AdminClient, userId: string) {
  const { data: watch } = await admin.from("watchlist").select("*").eq("user_id", userId);
  if (!watch?.length) return;
  const { data: items } = await admin.from("items").select("item_key, market_price").in("item_key", watch.map((w) => w.item_key));
  const price = new Map((items ?? []).map((i) => [i.item_key, i.market_price === null ? null : Number(i.market_price)]));
  const now = Date.now();
  for (const w of watch) {
    const market = price.get(w.item_key) ?? null;
    const sig = watchSignal({ buyTarget: w.buy_target === null ? null : Number(w.buy_target), sellTarget: w.sell_target === null ? null : Number(w.sell_target) }, market);
    if (sig.status === "no-price") continue;
    const signal = sig.status;
    if (signal !== w.last_signal) {
      const snoozed = w.snoozed_until !== null && Date.parse(w.snoozed_until) > now;
      if ((signal === "buy" || signal === "sell") && w.alert_in_app && !snoozed && market !== null) {
        await admin.from("alerts").insert({ user_id: userId, watch_id: w.id, item_name: w.item_name, kind: signal, market_price: market });
      }
      await admin.from("watchlist").update({ last_signal: signal }).eq("id", w.id);
    }
  }
}

/** Run one sync for one user with the service-role client. Never throws; records the run. */
export async function syncUser(userId: string, admin: AdminClient): Promise<SyncSummary> {
  const started = new Date().toISOString();
  // Claim the connection so overlapping syncs (cron + Sync now + on-open) don't run twice.
  const { data: claimed } = await admin
    .from("torn_connections")
    .update({ last_synced_at: started })
    .eq("user_id", userId)
    .or(`last_synced_at.is.null,last_synced_at.lt.${new Date(Date.now() - CLAIM_MS).toISOString()}`)
    .select("*")
    .maybeSingle();
  if (!claimed) {
    const { count } = await admin.from("torn_connections").select("user_id", { count: "exact", head: true }).eq("user_id", userId);
    return { status: "skipped", newTrades: 0, duplicates: 0, unparsed: 0, message: count ? "A sync just ran — try again in a minute." : "No Torn API key saved." };
  }
  const conn = claimed;

  let summary: SyncSummary;
  let cursor: CursorState | null =
    conn.last_log_timestamp === null
      ? null
      : { lastLog: Number(conn.last_log_timestamp), backfillTo: conn.backfill_to === null ? null : Number(conn.backfill_to), backfillMax: conn.backfill_max === null ? null : Number(conn.backfill_max) };
  let connStatus: "ok" | "attention" | "error" = "ok";
  try {
    const key = decryptKey({ cipher: conn.key_cipher, iv: conn.key_iv, tag: conn.key_tag });
    const types = await tradeLogTypes(admin, key);
    const names = await refreshItems(admin, key);

    if (cursor === null) {
      // First sync: start after the newest trade imported from the old tracker, else 30 days back.
      const { data: newestLegacy } = await admin
        .from("transactions")
        .select("occurred_at")
        .eq("user_id", userId)
        .eq("source", "legacy")
        .order("occurred_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      cursor = { lastLog: firstSyncFrom(newestLegacy?.occurred_at ?? null, Date.now()), backfillTo: null, backfillMax: null };
    }

    const ids = types.map((t) => t.id).join(",");
    const result = await collectLogs(
      (p) => tornFetch<LogPage>("/user/log", key, { log: ids, limit: p.limit, from: p.from, to: p.to, nanostamp: p.nanostamp }),
      { from: cursor.lastLog, to: cursor.backfillTo ?? undefined },
      { limit: LIMIT, maxPages: MAX_PAGES },
    );
    const kinds = new Map(types.map((t) => [t.id, t]));
    const drafts: DraftTrade[] = [];
    const review: { user_id: string; source: "torn_api"; external_id: string; raw: Json; reason: string }[] = [];
    for (const e of result.entries) {
      const kind = kinds.get(e.details?.id);
      if (!kind) continue;
      const m = mapTornLog(e, kind, names);
      if (m.ok) drafts.push(m.trade);
      else review.push({ user_id: userId, source: "torn_api", external_id: String(e.id), raw: e as unknown as Json, reason: m.reason });
    }

    // Stable order so identical same-second trades get the same #n as their pasted copies.
    drafts.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || (a.tornLogId ?? "").localeCompare(b.tornLogId ?? ""));
    const inserted = await insertDrafts(admin, userId, suffixDuplicateKeys(drafts).map(toRow));
    if (review.length) await admin.from("sync_review").upsert(review, { onConflict: "user_id,external_id", ignoreDuplicates: true });
    await snapshotPrices(admin, userId);
    await evaluateAlerts(admin, userId);
    cursor = nextCursor(cursor, result);

    summary = {
      status: review.length ? "warning" : "ok",
      newTrades: inserted,
      duplicates: drafts.length - inserted,
      unparsed: review.length,
      message: [
        inserted ? `${inserted} new trade${inserted === 1 ? "" : "s"}` : "No new trades",
        review.length ? `${review.length} log ${review.length === 1 ? "entry" : "entries"} need review` : null,
        result.truncated ? "older history continues next run" : null,
      ]
        .filter(Boolean)
        .join(" · "),
    };
  } catch (err) {
    if (err instanceof TornApiError) {
      connStatus = ["bad-key", "access", "paused"].includes(err.info.kind) ? "attention" : "ok";
      summary = { status: err.info.kind === "rate" || err.info.kind === "retry" ? "warning" : "error", newTrades: 0, duplicates: 0, unparsed: 0, message: err.info.message };
    } else {
      connStatus = "error";
      summary = { status: "error", newTrades: 0, duplicates: 0, unparsed: 0, message: err instanceof Error ? err.message : "Sync failed" };
    }
  }

  await admin
    .from("torn_connections")
    .update({
      last_synced_at: new Date().toISOString(),
      ...(cursor ? { last_log_timestamp: cursor.lastLog, backfill_to: cursor.backfillTo, backfill_max: cursor.backfillMax } : {}),
      status: connStatus,
      last_error: summary.status === "ok" ? null : summary.message,
    })
    .eq("user_id", userId);
  await admin.from("sync_runs").insert({
    user_id: userId,
    started_at: started,
    finished_at: new Date().toISOString(),
    status: summary.status === "skipped" ? "ok" : summary.status,
    new_trades: summary.newTrades,
    duplicates: summary.duplicates,
    unparsed: summary.unparsed,
    message: summary.message,
  });
  return summary;
}
