import type { TradeType } from "./types";

/**
 * Identity of a trade across sources (Torn API, pasted log, legacy backup):
 * same item, side, quantity, total (to the cent) and second.
 */
export function dedupeKey(t: { itemKey: string; type: TradeType; quantity: number; totalPrice: number; occurredAt: string }): string {
  const seconds = Math.floor(Date.parse(t.occurredAt) / 1000);
  const total = Math.round(t.totalPrice * 100) / 100;
  return `${t.itemKey}|${t.type}|${t.quantity}|${total}|${seconds}`;
}
