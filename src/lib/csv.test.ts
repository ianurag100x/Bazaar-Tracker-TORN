import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";

describe("toCsv", () => {
  it("quotes fields with commas, quotes and newlines and neutralises formulas", () => {
    const csv = toCsv(["item", "note", "total"], [
      ["Bottle of Beer", 'say "hi", ok', 2380800],
      ["=HYPERLINK(1)", "line1\nline2", null],
    ]);
    expect(csv).toBe('item,note,total\r\nBottle of Beer,"say ""hi"", ok",2380800\r\n"\'=HYPERLINK(1)","line1\nline2",\r\n');
  });
});
