import { describe, expect, it } from "vitest";
import { collectLogs, firstSyncFrom, isSyncDue, nextCursor, type CursorState, type LogPage } from "./logCursor";

type Entry = { id: string; timestamp: number; details: { id: number; title: string; category: string }; data: Record<string, unknown> };

/** Fake Torn /user/log: inclusive from/to, limit, newest-first or oldest-first. */
function fakeSource(entries: Entry[], order: "newest" | "oldest") {
  return async (p: { from?: number; to?: number; limit: number; nanostamp?: string }): Promise<LogPage> => {
    let rows = entries.filter((e) => (p.from === undefined || e.timestamp >= p.from) && (p.to === undefined || e.timestamp <= p.to));
    rows = rows.sort((a, b) => (order === "newest" ? b.timestamp - a.timestamp : a.timestamp - b.timestamp));
    return { log: rows.slice(0, p.limit) };
  };
}

const make = (n: number, start: number): Entry[] =>
  Array.from({ length: n }, (_, i) => ({ id: `L${i}`, timestamp: start + i, details: { id: 1, title: "Bazaar buy", category: "x" }, data: {} }));

/** Run the cursor loop like the sync does, `runs` times, collecting every entry id. */
async function simulate(order: "newest" | "oldest", total: number, runs: number) {
  const entries = make(total, 1_000_000);
  const source = fakeSource(entries, order);
  let state: CursorState = { lastLog: 1_000_000, backfillTo: null, backfillMax: null };
  const got = new Set<string>();
  for (let r = 0; r < runs; r++) {
    const res = await collectLogs(source, { from: state.lastLog, to: state.backfillTo ?? undefined }, { limit: 100, maxPages: 20 });
    for (const e of res.entries) got.add(String(e.id));
    state = nextCursor(state, res);
  }
  return { got, state, entries };
}

describe("sync cursor", () => {
  it("never skips entries when a newest-first backlog exceeds one run", async () => {
    const { got, state, entries } = await simulate("newest", 2500, 3);
    expect(got.size).toBe(2500);
    expect(state.backfillTo).toBeNull();
    expect(state.lastLog).toBe(entries[entries.length - 1].timestamp);
  });

  it("never skips entries when the backlog is oldest-first", async () => {
    const { got, state } = await simulate("oldest", 2500, 3);
    expect(got.size).toBe(2500);
    expect(state.backfillTo).toBeNull();
  });

  it("marks a capped newest-first run as backfilling without advancing lastLog", async () => {
    const source = fakeSource(make(2500, 1_000_000), "newest");
    const res = await collectLogs(source, { from: 1_000_000 }, { limit: 100, maxPages: 20 });
    expect(res.truncated).toBe(true);
    const next = nextCursor({ lastLog: 1_000_000, backfillTo: null, backfillMax: null }, res);
    expect(next.lastLog).toBe(1_000_000);
    expect(next.backfillTo).toBe(res.oldestTs);
    expect(next.backfillMax).toBe(1_000_000 + 2499);
  });
});

describe("firstSyncFrom", () => {
  const now = Date.parse("2026-11-28T13:00:00Z");
  it("starts after the newest legacy-imported trade", () => {
    expect(firstSyncFrom("2026-08-25T10:00:00Z", now)).toBe(Date.parse("2026-08-25T10:00:00Z") / 1000 + 1);
  });
  it("otherwise looks back 30 days", () => {
    expect(firstSyncFrom(null, now)).toBe(now / 1000 - 30 * 86400);
  });
});

describe("isSyncDue", () => {
  const now = Date.parse("2026-11-28T13:00:00Z");
  it("is due when never synced or the interval has passed", () => {
    expect(isSyncDue({ paused: false, lastSyncedAt: null, intervalMinutes: 15 }, now)).toBe(true);
    expect(isSyncDue({ paused: false, lastSyncedAt: "2026-11-28T12:40:00Z", intervalMinutes: 15 }, now)).toBe(true);
  });
  it("is not due when paused or recently synced", () => {
    expect(isSyncDue({ paused: true, lastSyncedAt: null, intervalMinutes: 15 }, now)).toBe(false);
    expect(isSyncDue({ paused: false, lastSyncedAt: "2026-11-28T12:55:00Z", intervalMinutes: 15 }, now)).toBe(false);
  });
});
