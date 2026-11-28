import { describe, expect, it } from "vitest";
import { fetchAll } from "./fetchAll";

const rows = Array.from({ length: 2500 }, (_, i) => ({ i }));
/** Mimics PostgREST: inclusive range, never more than 1000 rows per request. */
const pager = (from: number, to: number) => Promise.resolve({ data: rows.slice(from, Math.min(to, from + 999) + 1), error: null });

describe("fetchAll", () => {
  it("collects every row past the 1000-row cap", async () => {
    const all = await fetchAll(pager);
    expect(all).toHaveLength(2500);
    expect(all.at(-1)).toEqual({ i: 2499 });
  });

  it("throws the database error instead of returning a partial list", async () => {
    await expect(fetchAll(() => Promise.resolve({ data: null, error: { message: "boom" } }))).rejects.toThrow("boom");
  });
});
