import type { Flip, OpenPosition } from "./types";

export type DateRange = { from?: Date; to?: Date };

function inRange(iso: string, range?: DateRange): boolean {
  if (!range) return true;
  const t = Date.parse(iso);
  if (range.from && t < range.from.getTime()) return false;
  if (range.to && t > range.to.getTime()) return false;
  return true;
}

export type Aggregate = {
  profit: number;
  cost: number;
  gross: number;
  tax: number;
  roi: number;
  flipCount: number;
  winCount: number;
  winRate: number;
  avgHoldMs: number;
  unitsSold: number;
};

/** Totals over flips whose SELL falls inside the range (period stats are by close date). */
export function aggregate(flips: Flip[], range?: DateRange): Aggregate {
  const list = flips.filter((f) => inRange(f.sellAt, range));
  const profit = sum(list, (f) => f.profit);
  const cost = sum(list, (f) => f.cost);
  const winCount = list.filter((f) => f.profit > 0).length;
  return {
    profit,
    cost,
    gross: sum(list, (f) => f.gross),
    tax: sum(list, (f) => f.tax),
    roi: cost > 0 ? profit / cost : 0,
    flipCount: list.length,
    winCount,
    winRate: list.length > 0 ? winCount / list.length : 0,
    avgHoldMs: list.length > 0 ? sum(list, (f) => f.holdMs) / list.length : 0,
    unitsSold: sum(list, (f) => f.quantity),
  };
}

export type ItemRow = {
  itemKey: string;
  itemName: string;
  flips: number;
  units: number;
  profit: number;
  cost: number;
  roi: number;
  avgBuy: number;
  avgSell: number;
  avgHoldMs: number;
};

export function itemBreakdown(flips: Flip[]): ItemRow[] {
  const map = new Map<string, ItemRow & { gross: number; hold: number }>();
  for (const f of flips) {
    const row = map.get(f.itemKey) ?? {
      itemKey: f.itemKey,
      itemName: f.itemName,
      flips: 0,
      units: 0,
      profit: 0,
      cost: 0,
      roi: 0,
      avgBuy: 0,
      avgSell: 0,
      avgHoldMs: 0,
      gross: 0,
      hold: 0,
    };
    row.flips += 1;
    row.units += f.quantity;
    row.profit += f.profit;
    row.cost += f.cost;
    row.gross += f.gross;
    row.hold += f.holdMs;
    row.itemName = f.itemName;
    map.set(f.itemKey, row);
  }
  return [...map.values()]
    .map(({ gross, hold, ...r }) => ({
      ...r,
      roi: r.cost > 0 ? r.profit / r.cost : 0,
      avgBuy: r.units > 0 ? r.cost / r.units : 0,
      avgSell: r.units > 0 ? gross / r.units : 0,
      avgHoldMs: r.flips > 0 ? hold / r.flips : 0,
    }))
    .sort((a, b) => b.profit - a.profit);
}

export function utcDay(d: Date | string): string {
  return (typeof d === "string" ? new Date(d) : d).toISOString().slice(0, 10);
}

/** One entry per UTC day from `from` to `to` inclusive, zero-filled, with a running total. */
export function dailyProfit(flips: Flip[], from: Date, to: Date): { date: string; profit: number; cumulative: number }[] {
  const byDay = new Map<string, number>();
  for (const f of flips) {
    const key = utcDay(f.sellAt);
    byDay.set(key, (byDay.get(key) ?? 0) + f.profit);
  }
  const out: { date: string; profit: number; cumulative: number }[] = [];
  let cumulative = 0;
  const day = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  const end = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate());
  while (day.getTime() <= end) {
    const key = utcDay(day);
    const profit = byDay.get(key) ?? 0;
    cumulative += profit;
    out.push({ date: key, profit, cumulative });
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return out;
}

/** Win rate per UTC day for the last `days` days ending today; null when a day had no flips. */
export function dailyWinRate(flips: Flip[], days: number, today: Date): (number | null)[] {
  const from = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - (days - 1)));
  const stats = new Map<string, { wins: number; n: number }>();
  for (const f of flips) {
    const key = utcDay(f.sellAt);
    const s = stats.get(key) ?? { wins: 0, n: 0 };
    s.n += 1;
    if (f.profit > 0) s.wins += 1;
    stats.set(key, s);
  }
  const out: (number | null)[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(from);
    d.setUTCDate(from.getUTCDate() + i);
    const s = stats.get(utcDay(d));
    out.push(s && s.n > 0 ? s.wins / s.n : null);
  }
  return out;
}

export type GoalPace = {
  pct: number;
  remaining: number;
  daysLeft: number;
  neededPerDay: number;
  status: "ahead" | "on-track" | "behind" | "done";
};

/**
 * Month goal pace in UTC. daysLeft counts the days after today. With avgPerDay (your recent
 * average daily profit) the status compares the needed pace to it; otherwise it compares the
 * share of the goal reached with the share of the month elapsed.
 */
export function goalPace(monthToDate: number, goal: number, today: Date, avgPerDay?: number): GoalPace {
  const daysInMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0)).getUTCDate();
  const daysLeft = daysInMonth - today.getUTCDate();
  const remaining = Math.max(0, goal - monthToDate);
  const pct = goal > 0 ? monthToDate / goal : 0;
  const neededPerDay = daysLeft > 0 ? remaining / daysLeft : remaining;
  let status: GoalPace["status"];
  if (goal > 0 && remaining <= 0) status = "done";
  else if (avgPerDay !== undefined && avgPerDay > 0) {
    status = neededPerDay > avgPerDay * 1.25 ? "behind" : neededPerDay < avgPerDay * 0.8 ? "ahead" : "on-track";
  } else {
    const elapsed = today.getUTCDate() / daysInMonth;
    status = pct >= elapsed + 0.05 ? "ahead" : pct < elapsed - 0.1 ? "behind" : "on-track";
  }
  return { pct, remaining, daysLeft, neededPerDay, status };
}

export type ValuedPosition = OpenPosition & { market: number | null; value: number | null; unrealized: number | null };

/**
 * Value open positions at market price (by itemKey). Unpriced items count at cost in the
 * total value and are excluded from unrealized profit.
 */
export function valueInventory(
  positions: OpenPosition[],
  prices: Record<string, number>,
): { rows: ValuedPosition[]; cost: number; value: number; unrealized: number } {
  let cost = 0;
  let value = 0;
  let unrealized = 0;
  const rows = positions.map((p) => {
    const market = prices[p.itemKey];
    cost += p.cost;
    if (market === undefined || market === null || !Number.isFinite(market)) {
      value += p.cost;
      return { ...p, market: null, value: null, unrealized: null };
    }
    const v = p.quantity * market;
    value += v;
    unrealized += v - p.cost;
    return { ...p, market, value: v, unrealized: v - p.cost };
  });
  return { rows, cost, value, unrealized };
}

function sum<T>(list: T[], f: (x: T) => number): number {
  let s = 0;
  for (const x of list) s += f(x);
  return s;
}
