import { describe, expect, it } from "vitest";
import { mapTornError } from "./client";

describe("mapTornError", () => {
  it("classifies key and rate errors", () => {
    expect(mapTornError({ error: { code: 2, error: "Incorrect Key" } })).toMatchObject({ code: 2, kind: "bad-key" });
    expect(mapTornError({ error: { code: 16, error: "Access level of this key is not high enough" } })).toMatchObject({ kind: "access" });
    expect(mapTornError({ error: { code: 18, error: "API key has been paused by the owner" } })).toMatchObject({ kind: "paused" });
    expect(mapTornError({ error: { code: 5, error: "Too many requests" } })).toMatchObject({ kind: "rate" });
    for (const code of [9, 17, 24]) expect(mapTornError({ error: { code, error: "x" } })?.kind).toBe("retry");
  });

  it("accepts the flat {code, error} shape and gives a readable message", () => {
    const e = mapTornError({ code: 16, error: "Access level of this key is not high enough" });
    expect(e?.kind).toBe("access");
    expect(e?.message).toMatch(/full access/i);
  });

  it("returns null for successful responses", () => {
    expect(mapTornError({ log: [], _metadata: { links: {} } })).toBeNull();
    expect(mapTornError(null)).toBeNull();
  });
});
