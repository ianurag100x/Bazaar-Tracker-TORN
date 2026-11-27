import { describe, expect, it } from "vitest";
import { aggregate, dailyProfit, goalPace, itemBreakdown, valueInventory } from "./stats";
import type { Flip, OpenPosition } from "./types";

function flip(itemKey: string, profit: number, sellAt: string, extra: Partial<Flip> = {}): Flip {
  return {
    itemKey,
    itemName: itemKey,
    quantity: 1,
    buyUnitPrice: 100,
    sellUnitPrice: 100 + profit,
    cost: 100,
    gross: 100 + profit,
    tax: 0,
    profit,
    roi: profit / 100,
    buyAt: sellAt,
    sellAt,
    holdMs: 3_600_000,
    buyId: "b",
    sellId: "s",
    ...extra,
  };
}

describe("goalPace", () => {
  it("is behind when the needed daily profit is well above the average", () => {
    const r = goalPace(44.6e6, 50e6, new Date("2026-11-28T13:02:00Z"), 1.61e6);
    expect(r.daysLeft).toBe(2);
    expect(r.neededPerDay).toBeCloseTo(2.7e6, 0);
    expect(r.pct).toBeCloseTo(0.892, 3);
    expect(r.status).toBe("behind");
  });

  it("is done once the goal is reached", () => {
    expect(goalPace(51e6, 50e6, new Date("2026-11-20T00:00:00Z")).status).toBe("done");
  });
});

describe("dailyProfit", () => {
  it("zero-fills days with no flips and ends at the total", () => {
    const flips = [flip("beer", 10, "2026-11-01T05:00:00Z"), flip("beer", -4, "2026-11-03T23:59:00Z"), flip("xanax", 6, "2026-11-03T01:00:00Z")];
    const days = dailyProfit(flips, new Date("2026-11-01T00:00:00Z"), new Date("2026-11-04T00:00:00Z"));
    expect(days.map((d) => d.date)).toEqual(["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04"]);
    expect(days.map((d) => d.profit)).toEqual([10, 0, 2, 0]);
    expect(days[days.length - 1].cumulative).toBe(12);
  });
});

describe("aggregate", () => {
  it("filters flips by sell date and computes win rate and ROI", () => {
    const flips = [flip("a", 10, "2026-11-01T00:00:00Z"), flip("a", -5, "2026-11-02T00:00:00Z"), flip("a", 20, "2026-10-01T00:00:00Z")];
    const r = aggregate(flips, { from: new Date("2026-11-01T00:00:00Z") });
    expect(r.flipCount).toBe(2);
    expect(r.profit).toBe(5);
    expect(r.winCount).toBe(1);
    expect(r.winRate).toBe(0.5);
    expect(r.roi).toBeCloseTo(5 / 200, 9);
  });
});

describe("itemBreakdown", () => {
  it("sorts items by profit and computes average buy and sell", () => {
    const rows = itemBreakdown([flip("beer", 5, "2026-11-01T00:00:00Z"), flip("xanax", 50, "2026-11-01T00:00:00Z"), flip("beer", 15, "2026-11-02T00:00:00Z")]);
    expect(rows.map((r) => r.itemKey)).toEqual(["xanax", "beer"]);
    expect(rows[1].flips).toBe(2);
    expect(rows[1].avgBuy).toBe(100);
    expect(rows[1].avgSell).toBe(110);
  });
});

describe("valueInventory", () => {
  const pos = (itemKey: string, quantity: number, avgCost: number): OpenPosition => ({
    itemKey,
    itemName: itemKey,
    quantity,
    avgCost,
    cost: quantity * avgCost,
    oldestBuyAt: "2026-11-01T00:00:00Z",
    lots: [],
  });

  it("values priced items at market and leaves unpriced items at cost with market null", () => {
    const r = valueInventory([pos("xanax", 2, 800), pos("rare thing", 1, 50)], { xanax: 900 });
    expect(r.rows.find((x) => x.itemKey === "xanax")).toMatchObject({ market: 900, value: 1800, unrealized: 200 });
    expect(r.rows.find((x) => x.itemKey === "rare thing")).toMatchObject({ market: null, value: null, unrealized: null });
    expect(r.cost).toBe(1650);
    expect(r.value).toBe(1850);
    expect(r.unrealized).toBe(200);
  });
});
