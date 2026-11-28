import type { FifoResult, Flip, Lot, LotMatch, OpenPosition, Trade, UnmatchedSell } from "./types";

function compareTrades(a: Trade, b: Trade): number {
  const t = Date.parse(a.occurredAt) - Date.parse(b.occurredAt);
  if (t !== 0) return t;
  // Same instant: buys first, so a buy and a sell logged in the same second still match.
  if (a.type !== b.type) return a.type === "buy" ? -1 : 1;
  const c = (a.createdAt ?? "").localeCompare(b.createdAt ?? "");
  if (c !== 0) return c;
  return a.id.localeCompare(b.id);
}

/**
 * Match sells to the oldest open buy lots of the same item (FIFO).
 * Gross proceeds are taken from the sell's totalPrice (pro-rated), so fee-adjusted
 * fractional unit prices don't accumulate rounding error.
 */
export function computeFifo(trades: Trade[], taxRate: number): FifoResult {
  const byItem = new Map<string, Trade[]>();
  for (const t of trades) {
    const list = byItem.get(t.itemKey);
    if (list) list.push(t);
    else byItem.set(t.itemKey, [t]);
  }

  const flips: Flip[] = [];
  const openPositions: OpenPosition[] = [];
  const unmatchedSells: UnmatchedSell[] = [];
  const matchesBySell: Record<string, LotMatch[]> = {};

  for (const [key, list] of byItem) {
    const sorted = [...list].sort(compareTrades);
    const lots: Lot[] = [];
    let displayName = sorted[0].itemName.trim();

    for (const t of sorted) {
      displayName = t.itemName.trim() || displayName;
      if (t.type === "buy") {
        lots.push({ buyId: t.id, quantity: t.quantity, unitPrice: t.unitPrice, at: t.occurredAt });
        continue;
      }

      let remaining = t.quantity;
      const matches: LotMatch[] = [];
      while (remaining > 0 && lots.length > 0) {
        const lot = lots[0];
        const qty = Math.min(lot.quantity, remaining);
        const cost = qty * lot.unitPrice;
        const gross = t.quantity > 0 ? t.totalPrice * (qty / t.quantity) : 0;
        const tax = gross * taxRate;
        const profit = gross - tax - cost;
        flips.push({
          itemKey: key,
          itemName: displayName,
          quantity: qty,
          buyUnitPrice: lot.unitPrice,
          sellUnitPrice: t.unitPrice,
          cost,
          gross,
          tax,
          profit,
          roi: cost > 0 ? profit / cost : 0,
          buyAt: lot.at,
          sellAt: t.occurredAt,
          holdMs: Math.max(0, Date.parse(t.occurredAt) - Date.parse(lot.at)),
          buyId: lot.buyId,
          sellId: t.id,
        });
        matches.push({ buyId: lot.buyId, buyAt: lot.at, quantity: qty, unitPrice: lot.unitPrice, profit });
        lot.quantity -= qty;
        remaining -= qty;
        if (lot.quantity <= 0) lots.shift();
      }
      matchesBySell[t.id] = matches;
      if (remaining > 0) {
        unmatchedSells.push({ sellId: t.id, itemKey: key, itemName: displayName, quantity: remaining, sellUnitPrice: t.unitPrice, at: t.occurredAt });
      }
    }

    if (lots.length > 0) {
      const quantity = lots.reduce((s, l) => s + l.quantity, 0);
      const cost = lots.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
      openPositions.push({
        itemKey: key,
        itemName: displayName,
        quantity,
        avgCost: quantity > 0 ? cost / quantity : 0,
        cost,
        oldestBuyAt: lots[0].at,
        lots: lots.map((l) => ({ ...l })),
      });
    }
  }

  return { flips, openPositions, unmatchedSells, matchesBySell };
}
