import { describe, expect, it } from "vitest";
import { computeFifo } from "./fifo";
import { itemKey } from "./itemKey";
import type { Trade } from "./types";

let seq = 0;
function trade(
  type: Trade["type"],
  name: string,
  quantity: number,
  unitPrice: number,
  at: string,
  extra: Partial<Trade> = {},
): Trade {
  seq += 1;
  return {
    id: `t${seq}`,
    itemName: name,
    itemKey: itemKey(name),
    type,
    quantity,
    unitPrice,
    totalPrice: quantity * unitPrice,
    occurredAt: at,
    source: "manual",
    ...extra,
  };
}

describe("computeFifo", () => {
  it("matches oldest lots first", () => {
    const b1 = trade("buy", "Xanax", 10, 100, "2026-11-01T00:00:00Z");
    const b2 = trade("buy", "Xanax", 10, 120, "2026-11-02T00:00:00Z");
    const s1 = trade("sell", "Xanax", 15, 150, "2026-11-03T00:00:00Z");
    const r = computeFifo([s1, b2, b1], 0);

    expect(r.flips.map((f) => [f.quantity, f.buyUnitPrice])).toEqual([
      [10, 100],
      [5, 120],
    ]);
    expect(r.openPositions).toHaveLength(1);
    expect(r.openPositions[0].quantity).toBe(5);
    expect(r.openPositions[0].avgCost).toBe(120);
    expect(r.unmatchedSells).toEqual([]);
  });

  it("matchesBySell lists consumed lots", () => {
    const b1 = trade("buy", "Xanax", 10, 100, "2026-11-01T00:00:00Z");
    const b2 = trade("buy", "Xanax", 10, 120, "2026-11-02T00:00:00Z");
    const s1 = trade("sell", "Xanax", 15, 150, "2026-11-03T00:00:00Z");
    const r = computeFifo([b1, b2, s1], 0);

    expect(r.matchesBySell[s1.id]).toEqual([
      { buyId: b1.id, buyAt: b1.occurredAt, quantity: 10, unitPrice: 100, profit: 500 },
      { buyId: b2.id, buyAt: b2.occurredAt, quantity: 5, unitPrice: 120, profit: 150 },
    ]);
  });

  it("sell beyond held quantity leaves unmatched remainder", () => {
    const r = computeFifo(
      [trade("buy", "Card Skimmer", 5, 10, "2026-11-01T00:00:00Z"), trade("sell", "Card Skimmer", 8, 12, "2026-11-02T00:00:00Z")],
      0,
    );
    expect(r.flips).toHaveLength(1);
    expect(r.flips[0].quantity).toBe(5);
    expect(r.unmatchedSells).toHaveLength(1);
    expect(r.unmatchedSells[0].quantity).toBe(3);
    expect(r.openPositions).toEqual([]);
  });

  it("groups items case-insensitively", () => {
    const r = computeFifo(
      [trade("buy", "Xanax", 2, 100, "2026-11-01T00:00:00Z"), trade("sell", " xanax ", 2, 110, "2026-11-02T00:00:00Z")],
      0,
    );
    expect(r.flips).toHaveLength(1);
    expect(r.flips[0].profit).toBe(20);
    expect(r.unmatchedSells).toEqual([]);
  });

  it("applies tax rate to gross", () => {
    const r = computeFifo(
      [trade("buy", "Beer", 1, 100, "2026-11-01T00:00:00Z"), trade("sell", "Beer", 1, 200, "2026-11-02T00:00:00Z")],
      0.1,
    );
    expect(r.flips[0].tax).toBeCloseTo(20, 9);
    expect(r.flips[0].profit).toBeCloseTo(80, 9);
  });

  it("fractional unit prices and large totals", () => {
    const fee = computeFifo(
      [
        trade("buy", "Card Skimmer", 6, 4880, "2026-11-01T00:00:00Z"),
        trade("sell", "Card Skimmer", 6, 32876 / 6, "2026-11-02T00:00:00Z", { totalPrice: 32876 }),
      ],
      0,
    );
    expect(Math.abs(fee.flips[0].profit - 3596)).toBeLessThan(1e-6);

    const big = computeFifo(
      [trade("buy", "Xanax", 3_000_000, 811_400, "2026-11-01T00:00:00Z"), trade("sell", "Xanax", 3_000_000, 828_300, "2026-11-02T00:00:00Z")],
      0,
    );
    expect(big.flips[0].profit).toBe(50_700_000_000);
  });

  it("matches buys before sells at the same instant", () => {
    const at = "2026-11-01T00:00:00Z";
    const r = computeFifo([trade("sell", "Beer", 1, 20, at), trade("buy", "Beer", 1, 10, at)], 0);
    expect(r.flips).toHaveLength(1);
    expect(r.unmatchedSells).toEqual([]);
  });
});
