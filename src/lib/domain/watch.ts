export type WatchSignal = {
  status: "sell" | "buy" | "watching" | "no-price";
  /** Money between market and the nearest target (0 inside a window). */
  distance: number | null;
  nearest: "buy" | "sell" | null;
  /** 0..1, how close the market is to the nearest target (1 = in the window). */
  progress: number;
};

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Sell window when market ≥ sell target, buy window when market ≤ buy target. */
export function watchSignal(w: { buyTarget: number | null; sellTarget: number | null }, market: number | null): WatchSignal {
  if (market === null || !Number.isFinite(market)) return { status: "no-price", distance: null, nearest: null, progress: 0 };
  const { buyTarget: buy, sellTarget: sell } = w;
  if (sell !== null && market >= sell) return { status: "sell", distance: 0, nearest: "sell", progress: 1 };
  if (buy !== null && market <= buy) return { status: "buy", distance: 0, nearest: "buy", progress: 1 };

  if (buy !== null && sell !== null) {
    const toSell = sell - market;
    const toBuy = market - buy;
    const nearest = toSell <= toBuy ? "sell" : "buy";
    const span = sell - buy;
    const pos = span > 0 ? (market - buy) / span : 0;
    return { status: "watching", nearest, distance: nearest === "sell" ? toSell : toBuy, progress: clamp01(nearest === "sell" ? pos : 1 - pos) };
  }
  if (sell !== null) return { status: "watching", nearest: "sell", distance: sell - market, progress: clamp01(sell > 0 ? market / sell : 0) };
  if (buy !== null) return { status: "watching", nearest: "buy", distance: market - buy, progress: clamp01(market > 0 ? buy / market : 0) };
  return { status: "watching", nearest: null, distance: null, progress: 0 };
}
