export type LogWindow = { from?: number; to?: number };
export type NextWindow = { done: true } | { stuck: true } | { next: LogWindow };

/**
 * Decide the next /user/log request. Torn doesn't document the result order, so detect it
 * from the page: newest-first pages move `to` back, oldest-first pages move `from` forward.
 * Bounds are inclusive (1-second resolution); repeated entries are dropped by id upstream.
 */
export function nextLogWindow(batch: { id: string; timestamp: number }[], limit: number, current: LogWindow): NextWindow {
  if (batch.length < limit) return { done: true };
  const first = batch[0].timestamp;
  const last = batch[batch.length - 1].timestamp;
  if (first >= last) {
    // Newest first: continue with older entries.
    if (current.to !== undefined && last >= current.to) return { stuck: true };
    if (first === last && current.to === undefined && current.from !== undefined && last <= current.from) return { stuck: true };
    return { next: { from: current.from, to: last } };
  }
  if (current.from !== undefined && last <= current.from) return { stuck: true };
  return { next: { from: last, to: current.to } };
}
