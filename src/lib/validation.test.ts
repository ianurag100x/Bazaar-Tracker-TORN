import { describe, expect, it } from "vitest";
import { parseTctInput, tradeFormSchema } from "./validation";

const base = { itemName: " Xanax ", type: "buy", quantity: "3", price: "808500", priceMode: "unit", occurredAt: "2026-11-28T12:20", counterparty: "", note: "" };

describe("tradeFormSchema", () => {
  it("accepts a unit-price trade and computes the total", () => {
    const r = tradeFormSchema.parse(base);
    expect(r).toMatchObject({ itemName: "Xanax", itemKey: "xanax", type: "buy", quantity: 3, unitPrice: 808500, totalPrice: 2425500, counterparty: null, note: null });
    expect(r.occurredAt).toBe("2026-11-28T12:20:00.000Z");
  });

  it("derives the unit price from a total", () => {
    const r = tradeFormSchema.parse({ ...base, quantity: "6", price: "32876", priceMode: "total" });
    expect(r.totalPrice).toBe(32876);
    expect(r.unitPrice).toBeCloseTo(32876 / 6, 9);
  });

  it("rejects zero quantity and negative prices with readable messages", () => {
    const q = tradeFormSchema.safeParse({ ...base, quantity: "0" });
    expect(q.success).toBe(false);
    if (!q.success) expect(q.error.issues[0].message).toMatch(/quantity/i);
    expect(tradeFormSchema.safeParse({ ...base, price: "-1" }).success).toBe(false);
    expect(tradeFormSchema.safeParse({ ...base, itemName: "  " }).success).toBe(false);
    expect(tradeFormSchema.safeParse({ ...base, occurredAt: "yesterday-ish" }).success).toBe(false);
  });
});

describe("parseTctInput", () => {
  it("reads a datetime-local value as Torn City Time (UTC)", () => {
    expect(parseTctInput("2026-11-28T12:44")).toBe("2026-11-28T12:44:00.000Z");
    expect(parseTctInput("2026-11-28T12:44:19")).toBe("2026-11-28T12:44:19.000Z");
    expect(parseTctInput("nope")).toBeNull();
  });
});
