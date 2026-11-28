import Link from "next/link";
import { SignalPill } from "@/components/bits";
import { WatchForm } from "@/components/forms";
import { Hero } from "@/components/shell/Hero";
import { btn, Card, CardHeader, EmptyState, cx } from "@/components/ui";
import { requestNow } from "@/lib/clock";
import { fetchAll, getLedger } from "@/lib/data/ledger";
import { formatMoney, formatPct, formatTct } from "@/lib/domain/format";
import { watchSignal } from "@/lib/domain/watch";
import { createClient } from "@/lib/supabase/server";
import { markAlertsRead, removeWatch, snoozeWatch } from "./actions";

export default async function WatchlistPage() {
  const ledger = await getLedger();
  const { watchlist, prices, fifo } = ledger;
  const now = requestNow().getTime();
  const supabase = await createClient();

  const ids = watchlist.map((w) => w.torn_item_id ?? ledger.itemIds[w.item_key]).filter((x): x is number => typeof x === "number");
  const [{ data: history }, { data: alerts }, catalog] = await Promise.all([
    ids.length
      ? supabase.from("item_prices").select("torn_item_id, captured_at, market_price").in("torn_item_id", ids).gte("captured_at", new Date(now - 25 * 3_600_000).toISOString()).order("captured_at")
      : Promise.resolve({ data: [] as { torn_item_id: number; captured_at: string; market_price: number }[] }),
    supabase.from("alerts").select("*").order("created_at", { ascending: false }).limit(8),
    fetchAll<{ name: string }>((a, b) => supabase.from("items").select("name").order("name").range(a, b)),
  ]);

  const firstPrice = new Map<number, number>();
  for (const h of history ?? []) if (!firstPrice.has(h.torn_item_id)) firstPrice.set(h.torn_item_id, Number(h.market_price));
  const held = new Map(fifo.openPositions.map((p) => [p.itemKey, p]));

  const rows = watchlist
    .map((w) => {
      const market = prices[w.item_key] ?? null;
      const sig = watchSignal({ buyTarget: w.buy_target, sellTarget: w.sell_target }, market);
      const id = w.torn_item_id ?? ledger.itemIds[w.item_key];
      const start = id !== undefined ? firstPrice.get(id) : undefined;
      const change = market !== null && start ? market / start - 1 : null;
      const snoozed = w.snoozed_until !== null && Date.parse(w.snoozed_until) > now;
      return { w, market, sig, change, snoozed, pos: held.get(w.item_key) };
    })
    .sort((a, b) => (b.sig.progress === a.sig.progress ? a.w.item_name.localeCompare(b.w.item_name) : b.sig.progress - a.sig.progress));
  const firing = rows.filter((r) => (r.sig.status === "sell" || r.sig.status === "buy") && !r.snoozed);
  const unread = (alerts ?? []).filter((a) => !a.read_at).length;
  const knownItems = catalog.length ? catalog.map((c) => c.name) : [...new Set(ledger.trades.map((t) => t.itemName))].sort();

  return (
    <>
      <Hero active="watchlist" title="Watchlist" subtitle={`${watchlist.length} items watched · ${firing.length} signal${firing.length === 1 ? "" : "s"} now · prices refresh with each sync`} />
      <main className="flex flex-col gap-3.5 px-6 pb-7 pt-[22px]">
        {firing.length > 0 && (
          <section aria-label="Signals right now" className="grid grid-cols-[repeat(auto-fit,minmax(300px,1fr))] gap-3">
            {firing.map(({ w, market, sig, pos }) => {
              const sell = sig.status === "sell";
              const note = sell
                ? pos
                  ? `You hold ${pos.quantity.toLocaleString("en-US")}. Selling at target makes about ${formatMoney(((w.sell_target ?? 0) - pos.avgCost) * pos.quantity, { compact: true, signed: true })}.`
                  : "You don't hold any right now."
                : pos
                  ? `You hold ${pos.quantity.toLocaleString("en-US")} at ${formatMoney(pos.avgCost)} average.`
                  : "Good moment to restock if the margin still works.";
              return (
                <div key={w.id} className={cx("flex flex-col gap-3 rounded-[22px] border-2 bg-card p-[18px]", sell ? "border-sell" : "border-buy")}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[17px] font-semibold">{w.item_name}</span>
                    <span className={cx("rounded-full px-2.5 py-[3px] text-[11.5px] font-bold tracking-wide", sell ? "bg-accent text-accent-ink" : "bg-buy text-white")}>
                      {sell ? "SELL WINDOW" : "BUY WINDOW"}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2.5">
                    <span className="num text-[30px] tracking-tight">{formatMoney(market ?? 0)}</span>
                    <span className="text-[13px] text-muted">target {sell ? `≥ ${formatMoney(w.sell_target ?? 0)}` : `≤ ${formatMoney(w.buy_target ?? 0)}`}</span>
                  </div>
                  <span className="text-[13px] leading-normal text-muted">{note}</span>
                  <div className="flex gap-2">
                    <Link href={`/items/${encodeURIComponent(w.item_key)}`} className={btn("primary", "sm")}>
                      Open item
                    </Link>
                    <form action={snoozeWatch}>
                      <input type="hidden" name="id" value={w.id} />
                      <button type="submit" className={btn("outline", "sm")}>
                        Snooze 1h
                      </button>
                    </form>
                  </div>
                </div>
              );
            })}
          </section>
        )}

        <div className="flex flex-wrap items-start gap-3.5">
          <Card label="Watched items" className="flex-[2.2_1_640px]">
            <CardHeader title="Watched items" subtitle="Sorted by closeness to a target" />
            {rows.length === 0 ? (
              <EmptyState title="Nothing watched yet" body="Add an item with a buy and/or sell target. You'll get a signal here and on the dashboard when the market reaches it." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] border-collapse text-[13.5px]">
                  <thead>
                    <tr className="text-left text-[12.5px] text-muted">
                      <th className="py-2.5 pr-2 font-medium">Item</th>
                      <th className="px-2 text-right font-medium">Market</th>
                      <th className="px-2 text-right font-medium">24h</th>
                      <th className="px-2 text-right font-medium">Buy at ≤</th>
                      <th className="px-2 text-right font-medium">Sell at ≥</th>
                      <th className="px-2 font-medium">Nearest target</th>
                      <th className="px-2 text-right font-medium">Status</th>
                      <th className="pl-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ w, market, sig, change, snoozed }) => (
                      <tr key={w.id} className="border-t border-line">
                        <td className="py-2.5 pr-2">
                          <Link href={`/items/${encodeURIComponent(w.item_key)}`} className="font-semibold hover:underline">
                            {w.item_name}
                          </Link>
                        </td>
                        <td className="num px-2 text-right">{market === null ? "—" : formatMoney(market)}</td>
                        <td className={cx("num px-2 text-right", change === null ? "text-faint" : change > 0 ? "text-profit" : change < 0 ? "text-loss" : "text-muted")}>
                          {change === null ? "—" : formatPct(change, { signed: true })}
                        </td>
                        <td className="num px-2 text-right text-buy-ink">{w.buy_target === null ? "—" : formatMoney(w.buy_target)}</td>
                        <td className="num px-2 text-right text-sell-ink">{w.sell_target === null ? "—" : formatMoney(w.sell_target)}</td>
                        <td className="min-w-[170px] px-2">
                          <div className="flex flex-col gap-1">
                            <span className="text-[12.5px] text-muted">
                              {sig.status === "sell" ? "At sell target" : sig.status === "buy" ? "At buy target" : sig.distance !== null && sig.nearest ? `${formatMoney(sig.distance, { compact: true })} to ${sig.nearest}` : "No price yet"}
                            </span>
                            <div className="h-1.5 rounded-full" style={{ background: "repeating-linear-gradient(135deg, var(--line-strong) 0 1px, var(--inset) 1px 6px)" }}>
                              <div
                                className="h-full rounded-full"
                                style={{ width: `${Math.round(sig.progress * 100)}%`, background: sig.nearest === "buy" ? "var(--buy)" : sig.status === "watching" ? "var(--text)" : "var(--sell)" }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="px-2 text-right">{snoozed ? <span className="text-[12px] text-faint">Snoozed</span> : <SignalPill status={sig.status} />}</td>
                        <td className="pl-2 text-right">
                          <form action={removeWatch}>
                            <input type="hidden" name="id" value={w.id} />
                            <button type="submit" aria-label={`Stop watching ${w.item_name}`} className="text-[12px] text-faint hover:text-loss">
                              Remove
                            </button>
                          </form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-3.5">
            <Card label="Add to watchlist">
              <h2 className="text-[18px] font-semibold">Add an item</h2>
              <WatchForm knownItems={knownItems} submitLabel="Add to watchlist" />
            </Card>
            <Card label="Recent alerts" className="gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[18px] font-semibold">Recent alerts</h2>
                {unread > 0 && (
                  <form action={markAlertsRead}>
                    <button type="submit" className="text-[12.5px] text-muted hover:text-text">
                      Mark {unread} read
                    </button>
                  </form>
                )}
              </div>
              {(alerts ?? []).length === 0 && <p className="text-[13px] text-muted">No alerts yet. They appear when a sync sees a price reach your target.</p>}
              {(alerts ?? []).map((a) => (
                <div key={a.id} className="flex items-center gap-2.5 border-t border-line py-2.5">
                  <span className={cx("size-2 shrink-0 rounded-full", a.kind === "sell" ? "bg-sell" : "bg-buy")} />
                  <span className={cx("flex-1 text-[13px]", !a.read_at && "font-semibold")}>
                    {a.item_name} {a.kind === "sell" ? "reached your sell target" : "dropped to your buy target"} at {formatMoney(Number(a.market_price))}
                  </span>
                  <span className="num text-[12px] text-faint">{formatTct(a.created_at, "datetime")}</span>
                </div>
              ))}
            </Card>
          </div>
        </div>
      </main>
    </>
  );
}
