import type { TornLogEntry } from "@/lib/domain/tornLog";
import { nextLogWindow, type LogWindow } from "./paging";

export type LogPage = { log: TornLogEntry[]; _metadata?: { nanostamp?: string } };
export type FetchLogPage = (p: { from?: number; to?: number; limit: number; nanostamp?: string }) => Promise<LogPage>;

export type CollectResult = {
  entries: TornLogEntry[];
  /** True when the run stopped before reaching the end of the window (page cap or stuck second). */
  truncated: boolean;
  order: "newest" | "oldest" | "unknown";
  oldestTs: number | null;
  newestTs: number | null;
};

/** Page through /user/log inside `start` (inclusive bounds), up to maxPages requests. */
export async function collectLogs(fetchPage: FetchLogPage, start: LogWindow, opts: { limit: number; maxPages: number }): Promise<CollectResult> {
  const seen = new Map<string, TornLogEntry>();
  let window: LogWindow = { ...start };
  let nanostamp: string | undefined;
  let order: CollectResult["order"] = "unknown";

  const finish = (truncated: boolean): CollectResult => {
    const entries = [...seen.values()];
    const ts = entries.map((e) => e.timestamp);
    return { entries, truncated, order, oldestTs: ts.length ? Math.min(...ts) : null, newestTs: ts.length ? Math.max(...ts) : null };
  };

  for (let page = 0; page < opts.maxPages; page++) {
    const res = await fetchPage({ from: window.from, to: nanostamp ? undefined : window.to, limit: opts.limit, nanostamp });
    const batch = (res.log ?? []).map((e) => ({ ...e, id: String(e.id) }));
    for (const e of batch) seen.set(String(e.id), e);
    if (order === "unknown" && batch.length >= 2) {
      const a = batch[0].timestamp;
      const b = batch[batch.length - 1].timestamp;
      order = a > b ? "newest" : a < b ? "oldest" : "unknown";
    }
    const step = nextLogWindow(batch.map((e) => ({ id: String(e.id), timestamp: e.timestamp })), opts.limit, window);
    if ("done" in step) return finish(false);
    if ("stuck" in step) {
      // 100+ entries in one second: continue with Torn's nanosecond cursor if it gave us one.
      if (!res._metadata?.nanostamp || res._metadata.nanostamp === nanostamp) return finish(true);
      nanostamp = res._metadata.nanostamp;
      continue;
    }
    nanostamp = undefined;
    window = step.next;
  }
  return finish(true);
}

/**
 * Where the next sync resumes. A newest-first run that stops early has fetched only the newest
 * part of its window, so it records `backfillTo` (the oldest second it reached) and keeps
 * `lastLog` where it was; the next run fills [lastLog, backfillTo] before moving forward.
 */
export type CursorState = { lastLog: number; backfillTo: number | null; backfillMax: number | null };

export function nextCursor(state: CursorState, res: CollectResult): CursorState {
  const seenMax = Math.max(state.lastLog, state.backfillMax ?? Number.NEGATIVE_INFINITY, res.newestTs ?? Number.NEGATIVE_INFINITY);
  if (!res.truncated) return { lastLog: seenMax, backfillTo: null, backfillMax: null };
  if (res.order === "oldest") {
    return { lastLog: Math.max(state.lastLog, res.newestTs ?? state.lastLog), backfillTo: state.backfillTo, backfillMax: state.backfillMax };
  }
  return { lastLog: state.lastLog, backfillTo: res.oldestTs ?? state.backfillTo, backfillMax: seenMax };
}

/**
 * First sync window start: just after the newest trade imported from the old tracker (its times
 * may be offset, so we don't overlap it), otherwise 30 days back.
 */
export function firstSyncFrom(newestLegacyIso: string | null, nowMs: number): number {
  if (newestLegacyIso) return Math.floor(Date.parse(newestLegacyIso) / 1000) + 1;
  return Math.floor(nowMs / 1000) - 30 * 86_400;
}

export function isSyncDue(c: { paused: boolean; lastSyncedAt: string | null; intervalMinutes: number }, nowMs: number): boolean {
  if (c.paused) return false;
  if (!c.lastSyncedAt) return true;
  return nowMs - Date.parse(c.lastSyncedAt) >= (c.intervalMinutes - 1) * 60_000;
}
