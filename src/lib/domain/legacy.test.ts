import { describe, expect, it } from "vitest";
import { mapLegacyBackup } from "./legacy";

const backup = {
  version: 2,
  exportedAt: 1795800000000,
  settings: { bazaarTaxRate: 0.01 },
  categories: [{ id: "c0000000-0000-4000-8000-000000000001", name: "Giveaways", color: "#e3a73e" }],
  income: [
    { id: "i0000000-0000-4000-8000-000000000001", amount: 50000, categoryId: "c0000000-0000-4000-8000-000000000001", source: "Discord", timestamp: Date.parse("2026-11-01T00:00:00Z") },
  ],
  transactions: [
    { id: "a0000000-0000-4000-8000-000000000001", itemName: "Xanax", type: "buy", quantity: 3, unitPrice: 810999, totalPrice: 2432997, timestamp: Date.parse("2026-07-13T21:31:29Z"), source: "import", counterparty: "Mancua" },
    { id: "a0000000-0000-4000-8000-000000000002", itemName: "Card Skimmer", type: "sell", quantity: 11, unitPrice: 5612.36, totalPrice: 61736, timestamp: Date.parse("2025-05-04T17:22:30Z"), source: "import", note: "$1,910 fees deducted" },
    { id: "a0000000-0000-4000-8000-000000000003", itemName: "Beer", type: "buy", quantity: 1, unitPrice: 900, totalPrice: 900, timestamp: Date.parse("2026-11-02T10:00:00Z"), source: "manual" },
  ],
};

describe("mapLegacyBackup", () => {
  it("legacy import keeps original ids", () => {
    const r = mapLegacyBackup(backup);
    expect(r.transactions.map((t) => t.id)).toEqual(backup.transactions.map((t) => t.id));
    expect(r.transactions[0]).toMatchObject({ source: "legacy", itemKey: "xanax", occurredAt: "2026-07-13T21:31:29.000Z", counterparty: "Mancua" });
    expect(r.transactions[1].fees).toBe(1910);
    expect(r.income[0]).toMatchObject({ id: backup.income[0].id, categoryId: backup.categories[0].id, occurredAt: "2026-11-01T00:00:00.000Z" });
    expect(r.categories).toHaveLength(1);
  });

  it("taxRate from settings.bazaarTaxRate", () => {
    expect(mapLegacyBackup(backup).taxRate).toBe(0.01);
  });

  it("shifts only pasted-log rows by shiftHours to fix old local-time parsing", () => {
    const r = mapLegacyBackup(backup, { shiftHours: 5 });
    expect(r.transactions[0].occurredAt).toBe("2026-07-14T02:31:29.000Z");
    expect(r.transactions[2].occurredAt).toBe("2026-11-02T10:00:00.000Z");
  });

  it("rejects non-backup json", () => {
    expect(() => mapLegacyBackup({ hello: "world" })).toThrow("Not a Bazaar Flip v1 backup");
    expect(() => mapLegacyBackup(null)).toThrow("Not a Bazaar Flip v1 backup");
  });
});
