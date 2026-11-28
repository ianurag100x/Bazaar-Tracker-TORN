import type { TradeType } from "./types";

/**
 * Identity of a trade across sources (Torn API, pasted log, legacy backup):
 * same item, side, quantity, total (to the cent) and second.
 */
/**
 * Two genuinely identical trades in the same second share a key. Number the repeats in a stable
 * order (key, key#2, key#3…) so both are stored, and the same pair from another source
 * (API vs pasted log) still lines up one-to-one.
 */
export function suffixDuplicateKeys<T extends { dedupeKey: string }>(items: T[]): T[] {
  const seen = new Map<string, number>();
  return items.map((it) => {
    const n = (seen.get(it.dedupeKey) ?? 0) + 1;
    seen.set(it.dedupeKey, n);
    return n === 1 ? it : { ...it, dedupeKey: `${it.dedupeKey}#${n}` };
  });
}

export function dedupeKey(t: { itemKey: string; type: TradeType; quantity: number; totalPrice: number; occurredAt: string }): string {
  const seconds = Math.floor(Date.parse(t.occurredAt) / 1000);
  const total = Math.round(t.totalPrice * 100) / 100;
  return `${t.itemKey}|${t.type}|${t.quantity}|${total}|${seconds}`;
}
