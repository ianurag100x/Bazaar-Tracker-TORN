import type { Transaction } from './db';

export interface Flip {
  itemName: string;
  quantity: number;
  buyUnitPrice: number;
  sellUnitPrice: number;
  cost: number;
  grossProceeds: number;
  tax: number;
  netProceeds: number;
  profit: number;
  roi: number; // fraction
  buyTimestamp: number;
  sellTimestamp: number;
  holdMs: number;
}

export interface UnmatchedSell {
  itemName: string;
  quantity: number;
  sellUnitPrice: number;
  timestamp: number;
}

export interface OpenPosition {
  itemName: string;
  quantity: number;
  avgBuyPrice: number;
  cost: number;
  oldestBuyTimestamp: number;
}

export interface FlipResult {
  flips: Flip[];
  unmatchedSells: UnmatchedSell[];
  openPositions: OpenPosition[];
}

interface BuyLot {
  qty: number;
  unitPrice: number;
  timestamp: number;
}

/** FIFO-match buys to sells per item to compute realized flips. */
export function computeFlips(transactions: Transaction[], taxRate: number): FlipResult {
  const byItem = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    const list = byItem.get(tx.itemName) ?? [];
    list.push(tx);
    byItem.set(tx.itemName, list);
  }

  const flips: Flip[] = [];
  const unmatchedSells: UnmatchedSell[] = [];
  const openPositions: OpenPosition[] = [];

  for (const [itemName, txs] of byItem) {
    const sorted = [...txs].sort((a, b) => a.timestamp - b.timestamp);
    const lots: BuyLot[] = [];

    for (const tx of sorted) {
      if (tx.type === 'buy') {
        lots.push({ qty: tx.quantity, unitPrice: tx.unitPrice, timestamp: tx.timestamp });
        continue;
      }
      // sell: consume oldest lots first
      let remaining = tx.quantity;
      while (remaining > 0 && lots.length > 0) {
        const lot = lots[0];
        const consumed = Math.min(lot.qty, remaining);
        const cost = consumed * lot.unitPrice;
        const grossProceeds = consumed * tx.unitPrice;
        const tax = grossProceeds * taxRate;
        const netProceeds = grossProceeds - tax;
        const profit = netProceeds - cost;
        flips.push({
          itemName,
          quantity: consumed,
          buyUnitPrice: lot.unitPrice,
          sellUnitPrice: tx.unitPrice,
          cost,
          grossProceeds,
          tax,
          netProceeds,
          profit,
          roi: cost > 0 ? profit / cost : 0,
          buyTimestamp: lot.timestamp,
          sellTimestamp: tx.timestamp,
          holdMs: Math.max(0, tx.timestamp - lot.timestamp),
        });
        lot.qty -= consumed;
        remaining -= consumed;
        if (lot.qty <= 0) lots.shift();
      }
      if (remaining > 0) {
        unmatchedSells.push({ itemName, quantity: remaining, sellUnitPrice: tx.unitPrice, timestamp: tx.timestamp });
      }
    }

    // leftover lots = open (unsold) inventory
    if (lots.length > 0) {
      const qty = lots.reduce((s, l) => s + l.qty, 0);
      const cost = lots.reduce((s, l) => s + l.qty * l.unitPrice, 0);
      openPositions.push({
        itemName,
        quantity: qty,
        avgBuyPrice: qty > 0 ? cost / qty : 0,
        cost,
        oldestBuyTimestamp: lots[0].timestamp,
      });
    }
  }

  return { flips, unmatchedSells, openPositions };
}

export interface AggregateStats {
  totalProfit: number;
  totalCost: number;
  totalTax: number;
  overallRoi: number;
  flipCount: number;
  winCount: number;
  lossCount: number;
  winRate: number;
  avgProfitPerFlip: number;
  bestFlip: Flip | null;
  worstFlip: Flip | null;
  openPositionsValue: number;
}

export function computeAggregateStats(flips: Flip[], openPositions: OpenPosition[]): AggregateStats {
  const totalProfit = flips.reduce((s, f) => s + f.profit, 0);
  const totalCost = flips.reduce((s, f) => s + f.cost, 0);
  const totalTax = flips.reduce((s, f) => s + f.tax, 0);
  const winCount = flips.filter((f) => f.profit > 0).length;
  const lossCount = flips.filter((f) => f.profit < 0).length;
  const best = flips.reduce<Flip | null>((b, f) => (!b || f.profit > b.profit ? f : b), null);
  const worst = flips.reduce<Flip | null>((w, f) => (!w || f.profit < w.profit ? f : w), null);
  return {
    totalProfit,
    totalCost,
    totalTax,
    overallRoi: totalCost > 0 ? totalProfit / totalCost : 0,
    flipCount: flips.length,
    winCount,
    lossCount,
    winRate: flips.length > 0 ? winCount / flips.length : 0,
    avgProfitPerFlip: flips.length > 0 ? totalProfit / flips.length : 0,
    bestFlip: best,
    worstFlip: worst,
    openPositionsValue: openPositions.reduce((s, p) => s + p.cost, 0),
  };
}

export interface ItemBreakdown {
  itemName: string;
  flipCount: number;
  quantityFlipped: number;
  totalProfit: number;
  totalCost: number;
  roi: number;
  avgMargin: number;
  avgHoldMs: number;
}

export function computeItemBreakdown(flips: Flip[]): ItemBreakdown[] {
  const map = new Map<string, ItemBreakdown & { totalHoldMs: number }>();
  for (const f of flips) {
    const existing = map.get(f.itemName) ?? {
      itemName: f.itemName, flipCount: 0, quantityFlipped: 0, totalProfit: 0, totalCost: 0, roi: 0, avgMargin: 0, avgHoldMs: 0, totalHoldMs: 0,
    };
    existing.flipCount += 1;
    existing.quantityFlipped += f.quantity;
    existing.totalProfit += f.profit;
    existing.totalCost += f.cost;
    existing.totalHoldMs += f.holdMs;
    map.set(f.itemName, existing);
  }
  return Array.from(map.values())
    .map((it) => ({
      ...it,
      roi: it.totalCost > 0 ? it.totalProfit / it.totalCost : 0,
      avgMargin: it.totalProfit / it.flipCount,
      avgHoldMs: it.totalHoldMs / it.flipCount,
    }))
    .sort((a, b) => b.totalProfit - a.totalProfit);
}

export interface DailyProfit {
  date: string; // YYYY-MM-DD
  profit: number;
  cumulative: number;
}

export function computeProfitOverTime(flips: Flip[]): DailyProfit[] {
  const byDay = new Map<string, number>();
  for (const f of flips) {
    const d = new Date(f.sellTimestamp);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    byDay.set(key, (byDay.get(key) ?? 0) + f.profit);
  }
  const days = Array.from(byDay.entries()).sort(([a], [b]) => (a < b ? -1 : 1));
  let cumulative = 0;
  return days.map(([date, profit]) => {
    cumulative += profit;
    return { date, profit, cumulative };
  });
}
