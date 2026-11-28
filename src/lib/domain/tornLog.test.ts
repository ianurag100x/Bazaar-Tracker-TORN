import { describe, expect, it } from "vitest";
import { parseLog } from "./parser";
import { mapTornLog, pickTradeLogTypes } from "./tornLog";

const at = (iso: string) => Date.parse(iso) / 1000;

describe("pickTradeLogTypes", () => {
  it("selects the four trade kinds", () => {
    const picked = pickTradeLogTypes([
      { id: 1, title: "Bazaar buy" },
      { id: 2, title: "Bazaar sell" },
      { id: 3, title: "Item market buy" },
      { id: 4, title: "Item market sell" },
      { id: 5, title: "Attack" },
    ]);
    expect(picked).toEqual([
      { id: 1, title: "Bazaar buy", type: "buy", venue: "bazaar" },
      { id: 2, title: "Bazaar sell", type: "sell", venue: "bazaar" },
      { id: 3, title: "Item market buy", type: "buy", venue: "market" },
      { id: 4, title: "Item market sell", type: "sell", venue: "market" },
    ]);
  });
});

describe("mapTornLog", () => {
  const details = { id: 1, title: "Bazaar buy", category: "Bazaars" };

  it("maps an entry with items array and cost_each", () => {
    const r = mapTornLog(
      { id: "abc123", timestamp: at("2026-11-28T12:20:00Z"), details, data: { items: [{ id: 206, qty: 3 }], cost_each: 808500, cost_total: 2425500, seller: 12345 } },
      { type: "buy", venue: "bazaar" },
      { 206: "Xanax" },
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.trade).toMatchObject({ itemName: "Xanax", itemKey: "xanax", tornItemId: 206, type: "buy", quantity: 3, unitPrice: 808500, totalPrice: 2425500, counterparty: "12345", tornLogId: "abc123", source: "torn_api" });
      expect(r.trade.occurredAt).toBe("2026-11-28T12:20:00.000Z");
    }
  });

  it("maps an entry with item/quantity/price/fee keys", () => {
    const r = mapTornLog(
      { id: "x1", timestamp: at("2026-11-28T12:51:47Z"), details: { id: 4, title: "Item market sell", category: "Item market" }, data: { item: 206, quantity: 6, price: 5640, fee: 964 } },
      { type: "sell", venue: "market" },
      { 206: "Card Skimmer" },
    );
    expect(r.ok && r.trade).toMatchObject({ quantity: 6, totalPrice: 6 * 5640 - 964, fees: 964 });
  });

  it("subtracts the fee when the explicit total is gross, so it matches the pasted net line", () => {
    const sell = { type: "sell" as const, venue: "market" as const };
    const r = mapTornLog(
      { id: "f1", timestamp: at("2025-05-04T17:22:30Z"), details: { id: 4, title: "Item market sell", category: "Item market" }, data: { items: [{ id: 11, qty: 11 }], cost_each: 5786, cost_total: 63646, fee: 1910 } },
      sell,
      { 11: "Card Skimmer" },
    );
    const [p] = parseLog("17:22:30 - 04/05/25 You sold 11x Card Skimmer on the item market to Rigger69 at $5,786 each for a total of $61,736 after $1,910 in fees", new Date());
    expect(r.ok && r.trade).toMatchObject({ totalPrice: 61736, fees: 1910 });
    if (r.ok && p.ok) expect(r.trade.dedupeKey).toBe(p.trade.dedupeKey);
  });

  it("keeps an explicit total that is already net of the fee", () => {
    const r = mapTornLog(
      { id: "f2", timestamp: at("2025-05-04T17:22:30Z"), details: { id: 4, title: "Item market sell", category: "Item market" }, data: { item: 11, quantity: 11, cost_each: 5786, cost_total: 61736, fee: 1910 } },
      { type: "sell", venue: "market" },
      { 11: "Card Skimmer" },
    );
    expect(r.ok && r.trade.totalPrice).toBe(61736);
  });

  it("returns ok:false when quantity or price is missing", () => {
    const r = mapTornLog({ id: "x2", timestamp: at("2026-11-28T00:00:00Z"), details, data: { item: 206 } }, { type: "buy", venue: "bazaar" }, { 206: "Xanax" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/quantity/i);
  });

  it("parser and torn mapper agree on dedupe key", () => {
    const [p] = parseLog("12:44:19 - 28/11/26 You sold 2,400x Bottle of Beer on your bazaar to brewmaster_k at $992 each for a total of $2,380,800", new Date());
    const m = mapTornLog(
      { id: "s9", timestamp: at("2026-11-28T12:44:19Z"), details: { id: 2, title: "Bazaar sell", category: "Bazaars" }, data: { item: 180, quantity: 2400, price: 992, buyer: 77 } },
      { type: "sell", venue: "bazaar" },
      { 180: "Bottle of Beer" },
    );
    expect(p.ok && m.ok).toBe(true);
    if (p.ok && m.ok) expect(m.trade.dedupeKey).toBe(p.trade.dedupeKey);
  });
});
