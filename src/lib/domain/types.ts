export type TradeType = "buy" | "sell";
export type TradeSource = "torn_api" | "paste" | "manual" | "legacy";

/** One buy or sell as stored in `public.transactions` (camelCased). */
export type Trade = {
  id: string;
  itemName: string;
  /** Normalized name used to group FIFO lots — see itemKey(). */
  itemKey: string;
  type: TradeType;
  quantity: number;
  unitPrice: number;
  /** What actually changed hands; for item-market sells this is already net of fees. */
  totalPrice: number;
  /** ISO timestamp (UTC / Torn City Time). */
  occurredAt: string;
  createdAt?: string;
  source: TradeSource;
  counterparty?: string | null;
  note?: string | null;
  tornItemId?: number | null;
};

/** A trade parsed from a log/API/backup, not yet stored. */
export type DraftTrade = Omit<Trade, "id"> & {
  fees: number;
  dedupeKey: string;
  tornLogId?: string;
};

export type Flip = {
  itemKey: string;
  itemName: string;
  quantity: number;
  buyUnitPrice: number;
  sellUnitPrice: number;
  cost: number;
  gross: number;
  tax: number;
  profit: number;
  /** profit / cost */
  roi: number;
  buyAt: string;
  sellAt: string;
  holdMs: number;
  buyId: string;
  sellId: string;
};

export type Lot = { buyId: string; quantity: number; unitPrice: number; at: string };

export type OpenPosition = {
  itemKey: string;
  itemName: string;
  quantity: number;
  avgCost: number;
  cost: number;
  oldestBuyAt: string;
  lots: Lot[];
};

export type UnmatchedSell = {
  sellId: string;
  itemKey: string;
  itemName: string;
  quantity: number;
  sellUnitPrice: number;
  at: string;
};

export type LotMatch = { buyId: string; buyAt: string; quantity: number; unitPrice: number; profit: number };

export type FifoResult = {
  flips: Flip[];
  openPositions: OpenPosition[];
  unmatchedSells: UnmatchedSell[];
  matchesBySell: Record<string, LotMatch[]>;
};
