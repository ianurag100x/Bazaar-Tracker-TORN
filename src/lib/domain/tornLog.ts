import { dedupeKey } from "./dedupe";
import { itemKey } from "./itemKey";
import type { DraftTrade, TradeType } from "./types";

export type TradeLogKind = { type: TradeType; venue: "bazaar" | "market" };
export type TradeLogType = { id: number; title: string } & TradeLogKind;

const KINDS: { re: RegExp; kind: TradeLogKind }[] = [
  { re: /^bazaar buy$/i, kind: { type: "buy", venue: "bazaar" } },
  { re: /^bazaar sell$/i, kind: { type: "sell", venue: "bazaar" } },
  { re: /^item market buy$/i, kind: { type: "buy", venue: "market" } },
  { re: /^item market sell$/i, kind: { type: "sell", venue: "market" } },
];

/**
 * Torn doesn't document trade log type IDs, so we look them up by title from
 * GET /torn/logtypes and keep only the four bazaar / item-market trade kinds.
 */
export function pickTradeLogTypes(logtypes: { id: number; title: string }[]): TradeLogType[] {
  const out: TradeLogType[] = [];
  for (const lt of logtypes) {
    const hit = KINDS.find((k) => k.re.test(lt.title.trim()));
    if (hit) out.push({ id: lt.id, title: lt.title, ...hit.kind });
  }
  return out;
}

export type TornLogEntry = {
  id: string | number;
  timestamp: number;
  details: { id: number; title: string; category: string };
  data: Record<string, unknown>;
};

const asNum = (v: unknown): number | undefined => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return undefined;
};
const first = (data: Record<string, unknown>, keys: string[]): unknown => {
  for (const k of keys) if (data[k] !== undefined && data[k] !== null) return data[k];
  return undefined;
};

/**
 * Read one trade from a Torn log entry. The API documents `data` only as "dynamic key-value
 * pairs", so this tries the known spellings and refuses (ok:false) rather than guessing.
 */
export function mapTornLog(
  entry: TornLogEntry,
  kind: TradeLogKind,
  itemNames: Record<number, string>,
): { ok: true; trade: DraftTrade } | { ok: false; reason: string } {
  const data = entry.data ?? {};
  const items = Array.isArray(data.items) ? (data.items as Record<string, unknown>[]) : null;
  if (items && items.length > 1) return { ok: false, reason: "Log entry has several items" };
  const itemObj = items?.[0];

  const itemId = asNum(first(data, ["item", "item_id"])) ?? asNum(itemObj?.id);
  const quantity = asNum(first(data, ["qty", "quantity", "amount"])) ?? asNum(itemObj?.qty) ?? asNum(itemObj?.quantity);
  const unit = asNum(first(data, ["cost_each", "price", "price_each", "cost"]));
  const fees = asNum(first(data, ["fee", "fees", "tax"])) ?? 0;
  const explicitTotal = asNum(first(data, ["cost_total", "total", "total_cost"]));

  const name = (itemId !== undefined ? itemNames[itemId] : undefined) ?? (typeof data.item_name === "string" ? data.item_name : undefined);
  if (!name) return { ok: false, reason: itemId !== undefined ? `Unknown item id ${itemId}` : "Missing item" };
  if (quantity === undefined || quantity <= 0) return { ok: false, reason: "Missing quantity" };
  if (unit === undefined && explicitTotal === undefined) return { ok: false, reason: "Missing price" };

  // If Torn's total equals qty × unit (gross) and a fee is listed, the fee hasn't been taken off
  // yet. Pasted logs show the net total, so subtract it to match (same profit, same dedupe key).
  const isGross = explicitTotal !== undefined && unit !== undefined && fees > 0 && Math.abs(explicitTotal - quantity * unit) < 0.5;
  const totalPrice = explicitTotal === undefined ? quantity * (unit as number) - fees : isGross ? explicitTotal - fees : explicitTotal;
  const cp = first(data, ["seller", "buyer", "seller_id", "buyer_id", "player"]);
  const occurredAt = new Date(entry.timestamp * 1000).toISOString();
  const base = {
    itemName: name,
    itemKey: itemKey(name),
    tornItemId: itemId ?? null,
    type: kind.type,
    quantity,
    unitPrice: unit ?? totalPrice / quantity,
    totalPrice,
    occurredAt,
    source: "torn_api" as const,
    counterparty: cp === undefined ? null : String(cp),
    note: kind.venue === "market" ? "Item market" : null,
    fees,
  };
  return { ok: true, trade: { ...base, tornLogId: String(entry.id), dedupeKey: dedupeKey(base) } };
}
