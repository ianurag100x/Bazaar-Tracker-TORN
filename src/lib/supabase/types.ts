// Hand-written to match supabase/migrations. If you change the schema, update this file
// (or regenerate with `npx supabase gen types typescript --project-id <ref>` and keep the exports).

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Table<Row, Required extends keyof Row = never> = {
  Row: Row;
  Insert: Partial<Row> & Pick<Row, Required>;
  Update: Partial<Row>;
  Relationships: [];
};

export type ProfileRow = {
  id: string;
  email: string | null;
  display_name: string | null;
  torn_player_id: number | null;
  torn_name: string | null;
  role: "owner" | "member";
  tax_rate: number;
  monthly_goal: number | null;
  theme: "system" | "light" | "dark";
  invited_by: string | null;
  created_at: string;
  updated_at: string;
};

export type TransactionRow = {
  id: string;
  user_id: string;
  item_name: string;
  item_key: string;
  torn_item_id: number | null;
  type: "buy" | "sell";
  quantity: number;
  unit_price: number;
  total_price: number;
  fees: number;
  occurred_at: string;
  source: "torn_api" | "paste" | "manual" | "legacy";
  counterparty: string | null;
  note: string | null;
  torn_log_id: string | null;
  dedupe_key: string | null;
  created_at: string;
  updated_at: string;
};

export type IncomeCategoryRow = { id: string; user_id: string; name: string; color: string; created_at: string };

export type IncomeRow = {
  id: string;
  user_id: string;
  amount: number;
  category_id: string | null;
  source: string;
  note: string | null;
  occurred_at: string;
  created_at: string;
  updated_at: string;
};

export type WatchRow = {
  id: string;
  user_id: string;
  item_name: string;
  item_key: string;
  torn_item_id: number | null;
  buy_target: number | null;
  sell_target: number | null;
  alert_in_app: boolean;
  alert_email: boolean;
  snoozed_until: string | null;
  last_signal: "buy" | "sell" | "watching" | null;
  created_at: string;
  updated_at: string;
};

export type AlertRow = {
  id: string;
  user_id: string;
  watch_id: string | null;
  item_name: string;
  kind: "buy" | "sell";
  market_price: number;
  created_at: string;
  read_at: string | null;
};

export type TornConnectionRow = {
  user_id: string;
  key_cipher: string;
  key_iv: string;
  key_tag: string;
  key_last4: string;
  sync_interval_minutes: 5 | 15 | 30 | 60;
  paused: boolean;
  status: "ok" | "attention" | "error";
  last_synced_at: string | null;
  last_log_timestamp: number | null;
  backfill_to: number | null;
  backfill_max: number | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

export type SyncRunRow = {
  id: string;
  user_id: string;
  started_at: string;
  finished_at: string | null;
  status: "ok" | "warning" | "error";
  new_trades: number;
  duplicates: number;
  unparsed: number;
  message: string | null;
};

export type SyncReviewRow = {
  id: string;
  user_id: string;
  source: "torn_api" | "paste";
  external_id: string | null;
  raw: Json;
  reason: string;
  created_at: string;
  resolved_at: string | null;
};

export type ItemRowDb = {
  torn_item_id: number;
  name: string;
  item_key: string;
  type: string | null;
  market_price: number | null;
  updated_at: string;
};

export type ItemPriceRow = { torn_item_id: number; captured_at: string; market_price: number };
export type TornMetaRow = { key: string; value: Json; updated_at: string };

export type Database = {
  public: {
    Tables: {
      profiles: Table<ProfileRow, "id">;
      transactions: Table<TransactionRow, "item_name" | "item_key" | "type" | "quantity" | "unit_price" | "total_price" | "occurred_at" | "source">;
      income_categories: Table<IncomeCategoryRow, "name">;
      income: Table<IncomeRow, "amount" | "source">;
      watchlist: Table<WatchRow, "item_name" | "item_key">;
      alerts: Table<AlertRow, "item_name" | "kind" | "market_price">;
      torn_connections: Table<TornConnectionRow, "user_id" | "key_cipher" | "key_iv" | "key_tag" | "key_last4">;
      sync_runs: Table<SyncRunRow, "user_id">;
      sync_review: Table<SyncReviewRow, "user_id" | "source" | "raw" | "reason">;
      items: Table<ItemRowDb, "torn_item_id" | "name" | "item_key">;
      item_prices: Table<ItemPriceRow, "torn_item_id" | "market_price">;
      torn_meta: Table<TornMetaRow, "key" | "value">;
    };
    Views: Record<string, never>;
    Functions: {
      insert_trades: { Args: { p_user: string; p_rows: Json }; Returns: number };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
