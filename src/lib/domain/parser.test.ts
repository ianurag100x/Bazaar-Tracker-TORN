import { describe, expect, it } from "vitest";
import { parseCsv, parseLog } from "./parser";

const NOW = new Date("2026-11-28T13:00:00Z");

function ok(line: string) {
  const [r] = parseLog(line, NOW);
  if (!r.ok) throw new Error(`expected ok, got: ${r.reason}`);
  return r.trade;
}

describe("parseLog", () => {
  it("parses bazaar buy", () => {
    const t = ok("21:31:29 - 13/07/26 You bought 3x Xanax on Mancua's bazaar at $810,999 each for a total of $2,432,997");
    expect(t).toMatchObject({ type: "buy", itemName: "Xanax", itemKey: "xanax", quantity: 3, totalPrice: 2432997, unitPrice: 810999, fees: 0, source: "paste" });
    expect(t.occurredAt).toBe("2026-07-13T21:31:29.000Z");
  });

  it("parses item market sell with fees", () => {
    const t = ok("17:22:30 - 04/05/25 You sold 11x Card Skimmer on the item market to Rigger69 at $5,786 each for a total of $61,736 after $1,910 in fees");
    expect(t).toMatchObject({ type: "sell", quantity: 11, totalPrice: 61736, fees: 1910, counterparty: "Rigger69" });
    expect(t.unitPrice).toBeCloseTo(61736 / 11, 9);
    expect(t.occurredAt).toBe("2025-05-04T17:22:30.000Z");
  });

  it("a/an/some means qty 1", () => {
    expect(ok("01:44:38 - 19/07/26 You bought some Cough Syrup on Cabooose's bazaar at $1 each for a total of $1").quantity).toBe(1);
    expect(ok("01:44:29 - 19/07/26 You bought a Bottle of Champagne on Chiaotzu's bazaar at $1 each for a total of $1").itemName).toBe("Bottle of Champagne");
  });

  it("rejoins standalone timestamp lines", () => {
    const rows = parseLog("09:10:05 - 15/07/26\nYou bought 126x Car Battery on the item market from nulltracer at $300 each for a total of $37,800", NOW);
    expect(rows).toHaveLength(1);
    expect(rows[0].ok).toBe(true);
  });

  it("unmatched line returns ok:false with reason", () => {
    const [r] = parseLog("Traded with Orrin, 3 Xanax", NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/not a torn trade log line/i);
  });
});

describe("parseCsv", () => {
  it("maps columns including a date column", () => {
    const rows = parseCsv(
      "item,type,qty,price,date\nXanax,buy,2,800000,2026-11-01T10:00:00Z",
      { item: 0, type: 1, qty: 2, price: 3, priceIsTotal: false, date: 4, counterparty: null, hasHeader: true },
      NOW,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].ok && rows[0].trade).toMatchObject({ itemName: "Xanax", type: "buy", quantity: 2, totalPrice: 1600000, occurredAt: "2026-11-01T10:00:00.000Z" });
  });
});
