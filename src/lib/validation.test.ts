import { describe, expect, it } from "vitest";
import { incomeFormSchema, parseTctInput, settingsSchema, tradeFormSchema } from "./validation";

describe("settingsSchema", () => {
  it("turns a tax percentage into a fraction and parses the goal", () => {
    expect(settingsSchema.parse({ displayName: " Rook ", tornName: "", taxPct: "1.5", monthlyGoal: "$50,000,000" })).toEqual({
      displayName: "Rook",
      tornName: null,
      taxRate: 0.015,
      monthlyGoal: 50_000_000,
    });
  });

  it("allows an empty goal and rejects a tax rate of 100% or more", () => {
    expect(settingsSchema.parse({ displayName: "", tornName: "", taxPct: "0", monthlyGoal: "" }).monthlyGoal).toBeNull();
    expect(settingsSchema.safeParse({ displayName: "", tornName: "", taxPct: "100", monthlyGoal: "" }).success).toBe(false);
  });
});

describe("incomeFormSchema", () => {
  it("parses an income entry with an optional category", () => {
    const r = incomeFormSchema.parse({ amount: "50,000", source: "Discord giveaway", categoryId: "", note: "", occurredAt: "2026-11-01T10:00" });
    expect(r).toEqual({ amount: 50000, source: "Discord giveaway", categoryId: null, note: null, occurredAt: "2026-11-01T10:00:00.000Z" });
  });

  it("rejects zero amounts and a missing source", () => {
    expect(incomeFormSchema.safeParse({ amount: "0", source: "x", categoryId: "", note: "", occurredAt: "2026-11-01T10:00" }).success).toBe(false);
    expect(incomeFormSchema.safeParse({ amount: "5", source: " ", categoryId: "", note: "", occurredAt: "2026-11-01T10:00" }).success).toBe(false);
  });
});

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
