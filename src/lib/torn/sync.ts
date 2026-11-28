import "server-only";
import { decryptKey } from "@/lib/crypto";
import { itemKey } from "@/lib/domain/itemKey";
import { mapTornLog, pickTradeLogTypes, type TornLogEntry, type TradeLogType } from "@/lib/domain/tornLog";
import type { DraftTrade } from "@/lib/domain/types";
import { watchSignal } from "@/lib/domain/watch";
import type { AdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { TornApiError, tornFetch } from "./client";
import { nextLogWindow, type LogWindow } from "./paging";

const LIMIT = 100;
const MAX_PAGES = 20;
const ITEMS_TTL_MS = 60 * 60_000;
const LOGTYPES_TTL_MS = 7 * 24 * 60 * 60_000;
const FIRST_SYNC_LOOKBACK_S = 30 * 24 * 3600;

export type SyncSummary = { status: "ok" | "warning" | "error" | "skipped"; newTrades: number; duplicates: number; unparsed: number; message: string };

type LogsResponse = { log: TornLogEntry[]; _metadata?: { nanostamp?: string } };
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
    admin.from("transactions").select("item_key").eq("user_id", userId).gte("occurred_at", since).limit(5000),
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

/** Fetch trade log entries since `from` (inclusive), handling either result order. */
async function fetchLogs(key: string, ids: number[], from: number): Promise<{ entries: TornLogEntry[]; truncated: boolean }> {
  const seen = new Map<string, TornLogEntry>();
  let window: LogWindow = { from };
  let nanostamp: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await tornFetch<LogsResponse>("/user/log", key, {
      log: ids.join(","),
      limit: LIMIT,
      from: window.from,
      to: nanostamp ? undefined : window.to,
      nanostamp,
    });
    const batch = (res.log ?? []).map((e) => ({ ...e, id: String(e.id) }));
    for (const e of batch) seen.set(String(e.id), e);
    const step = nextLogWindow(batch.map((e) => ({ id: String(e.id), timestamp: e.timestamp })), LIMIT, window);
    if ("done" in step) return { entries: [...seen.values()], truncated: false };
    if ("stuck" in step) {
      // 100+ entries in one second: fall back to Torn's nanosecond cursor.
      if (!res._metadata?.nanostamp || res._metadata.nanostamp === nanostamp) return { entries: [...seen.values()], truncated: true };
      nanostamp = res._metadata.nanostamp;
      continue;
    }
    nanostamp = undefined;
    window = step.next;
  }
  return { entries: [...seen.values()], truncated: true };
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
  const { data: conn } = await admin.from("torn_connections").select("*").eq("user_id", userId).maybeSingle();
  if (!conn) return { status: "skipped", newTrades: 0, duplicates: 0, unparsed: 0, message: "No Torn API key saved." };

  let summary: SyncSummary;
  let lastLog = conn.last_log_timestamp === null ? null : Number(conn.last_log_timestamp);
  let connStatus: "ok" | "attention" | "error" = "ok";
  try {
    const key = decryptKey({ cipher: conn.key_cipher, iv: conn.key_iv, tag: conn.key_tag });
    const types = await tradeLogTypes(admin, key);
    const names = await refreshItems(admin, key);

    if (lastLog === null) {
      // First sync: start after the newest stored trade so legacy imports aren't duplicated.
      const { data: newest } = await admin.from("transactions").select("occurred_at").eq("user_id", userId).order("occurred_at", { ascending: false }).limit(1).maybeSingle();
      lastLog = newest ? Math.floor(Date.parse(newest.occurred_at) / 1000) + 1 : Math.floor(Date.now() / 1000) - FIRST_SYNC_LOOKBACK_S;
    }

    const { entries, truncated } = await fetchLogs(key, types.map((t) => t.id), lastLog);
    const kinds = new Map(types.map((t) => [t.id, t]));
    const drafts: DraftTrade[] = [];
    const review: { user_id: string; source: "torn_api"; external_id: string; raw: Json; reason: string }[] = [];
    let maxTs = lastLog;
    for (const e of entries) {
      maxTs = Math.max(maxTs, e.timestamp);
      const kind = kinds.get(e.details?.id);
      if (!kind) continue;
      const m = mapTornLog(e, kind, names);
      if (m.ok) drafts.push(m.trade);
      else review.push({ user_id: userId, source: "torn_api", external_id: String(e.id), raw: e as unknown as Json, reason: m.reason });
    }

    const inserted = await insertDrafts(admin, userId, drafts.map(toRow));
    if (review.length) await admin.from("sync_review").upsert(review, { onConflict: "user_id,external_id", ignoreDuplicates: true });
    await snapshotPrices(admin, userId);
    await evaluateAlerts(admin, userId);
    lastLog = truncated ? maxTs : Math.max(maxTs, lastLog);

    summary = {
      status: review.length || truncated ? "warning" : "ok",
      newTrades: inserted,
      duplicates: drafts.length - inserted,
      unparsed: review.length,
      message: [
        inserted ? `${inserted} new trade${inserted === 1 ? "" : "s"}` : "No new trades",
        review.length ? `${review.length} log ${review.length === 1 ? "entry" : "entries"} need review` : null,
        truncated ? "more to fetch next run" : null,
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
      last_log_timestamp: lastLog,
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
