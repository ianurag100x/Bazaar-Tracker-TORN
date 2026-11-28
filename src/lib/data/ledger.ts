import "server-only";
import { cache } from "react";
import { requireUser, type SessionUser } from "@/lib/auth";
import { computeFifo } from "@/lib/domain/fifo";
import type { FifoResult, Trade } from "@/lib/domain/types";
import { createClient } from "@/lib/supabase/server";
import type { ProfileRow, TransactionRow, WatchRow } from "@/lib/supabase/types";

type Client = Awaited<ReturnType<typeof createClient>>;

const PAGE = 1000; // PostgREST returns at most 1000 rows per request by default.

/** Fetch every row of a query by paging with range(). */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

export function toTrade(r: TransactionRow): Trade {
  return {
    id: r.id,
    itemName: r.item_name,
    itemKey: r.item_key,
    type: r.type,
    quantity: Number(r.quantity),
    unitPrice: Number(r.unit_price),
    totalPrice: Number(r.total_price),
    occurredAt: r.occurred_at,
    createdAt: r.created_at,
    source: r.source,
    counterparty: r.counterparty,
    note: r.note,
    tornItemId: r.torn_item_id,
  };
}

export type ConnectionStatus = {
  keyLast4: string;
  intervalMinutes: number;
  paused: boolean;
  status: "ok" | "attention" | "error";
  lastSyncedAt: string | null;
  lastError: string | null;
};

export type Ledger = {
  user: SessionUser;
  profile: ProfileRow;
  trades: Trade[];
  rows: Map<string, TransactionRow>;
  fifo: FifoResult;
  /** Market price by item_key (from the shared Torn item catalog). */
  prices: Record<string, number>;
  /** Torn item id by item_key. */
  itemIds: Record<string, number>;
  watchlist: WatchRow[];
  reviewCount: number;
  unreadAlerts: number;
  connection: ConnectionStatus | null;
};

async function loadProfile(supabase: Client, user: SessionUser): Promise<ProfileRow> {
  const { data } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  if (data) return { ...data, tax_rate: Number(data.tax_rate), monthly_goal: data.monthly_goal === null ? null : Number(data.monthly_goal) };
  // Profile rows are created by a trigger; fall back so the UI never crashes.
  const now = new Date().toISOString();
  return {
    id: user.id,
    email: user.email,
    display_name: user.email?.split("@")[0] ?? null,
    torn_player_id: null,
    torn_name: null,
    role: "member",
    tax_rate: 0,
    monthly_goal: null,
    theme: "system",
    invited_by: null,
    created_at: now,
    updated_at: now,
  };
}

/** Everything the signed-in user's pages need, loaded once per request. */
export const getLedger = cache(async (): Promise<Ledger> => {
  const user = await requireUser();
  const supabase = await createClient();

  const [profile, txRows, itemRows, watch, review, alerts, conn] = await Promise.all([
    loadProfile(supabase, user),
    fetchAll<TransactionRow>((a, b) => supabase.from("transactions").select("*").order("occurred_at", { ascending: true }).order("id").range(a, b)),
    fetchAll<{ item_key: string; torn_item_id: number; market_price: number | null }>((a, b) =>
      supabase.from("items").select("item_key, torn_item_id, market_price").order("torn_item_id").range(a, b),
    ),
    supabase.from("watchlist").select("*").order("item_name"),
    supabase.from("sync_review").select("id", { count: "exact", head: true }).is("resolved_at", null),
    supabase.from("alerts").select("id", { count: "exact", head: true }).is("read_at", null),
    supabase.from("torn_connections").select("key_last4, sync_interval_minutes, paused, status, last_synced_at, last_error").maybeSingle(),
  ]);

  const trades = txRows.map(toTrade);
  const prices: Record<string, number> = {};
  const itemIds: Record<string, number> = {};
  for (const it of itemRows) {
    itemIds[it.item_key] = it.torn_item_id;
    if (it.market_price !== null && Number(it.market_price) > 0) prices[it.item_key] = Number(it.market_price);
  }

  return {
    user,
    profile,
    trades,
    rows: new Map(txRows.map((r) => [r.id, r])),
    fifo: computeFifo(trades, profile.tax_rate),
    prices,
    itemIds,
    watchlist: (watch.data ?? []).map((w) => ({
      ...w,
      buy_target: w.buy_target === null ? null : Number(w.buy_target),
      sell_target: w.sell_target === null ? null : Number(w.sell_target),
    })),
    reviewCount: review.count ?? 0,
    unreadAlerts: alerts.count ?? 0,
    connection: conn.data
      ? {
          keyLast4: conn.data.key_last4,
          intervalMinutes: conn.data.sync_interval_minutes,
          paused: conn.data.paused,
          status: conn.data.status,
          lastSyncedAt: conn.data.last_synced_at,
          lastError: conn.data.last_error,
        }
      : null,
  };
});
