import { describe, expect, it } from "vitest";
import { suffixDuplicateKeys } from "./dedupe";
import { mapLegacyBackup } from "./legacy";
import { parseLog } from "./parser";

describe("suffixDuplicateKeys", () => {
  it("numbers repeats of the same key in order instead of dropping them", () => {
    const out = suffixDuplicateKeys([{ dedupeKey: "a" }, { dedupeKey: "a" }, { dedupeKey: "b" }, { dedupeKey: "a" }]);
    expect(out.map((x) => x.dedupeKey)).toEqual(["a", "a#2", "b", "a#3"]);
  });

  it("keeps two genuinely identical pasted lines as two trades", () => {
    const line = "09:10:05 - 15/07/26 You bought 1x Xanax on the item market from nulltracer at $800,000 each for a total of $800,000";
    const rows = parseLog(`${line}\n${line}`, new Date());
    const keys = rows.map((r) => (r.ok ? r.trade.dedupeKey : null));
    expect(keys[0]).not.toBeNull();
    expect(keys[1]).toBe(`${keys[0]}#2`);
  });

  it("keeps identical rows in a legacy backup instead of dropping them", () => {
    const tx = { itemName: "Beer", type: "buy", quantity: 1, unitPrice: 900, totalPrice: 900, timestamp: Date.parse("2026-11-02T10:00:00Z"), source: "manual" };
    const r = mapLegacyBackup({
      transactions: [
        { ...tx, id: "a0000000-0000-4000-8000-000000000010" },
        { ...tx, id: "a0000000-0000-4000-8000-000000000011" },
      ],
    });
    expect(r.transactions).toHaveLength(2);
    expect(r.transactions[1].dedupeKey).toBe(`${r.transactions[0].dedupeKey}#2`);
  });
});
