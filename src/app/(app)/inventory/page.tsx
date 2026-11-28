import Link from "next/link";
import { Initials, SignalPill } from "@/components/bits";
import { ShareBar } from "@/components/charts";
import { markAlreadyOwned } from "@/app/(app)/trades/actions";
import { Hero } from "@/components/shell/Hero";
import { AccentChip, btn, Card, CardHeader, EmptyState, Kpi, StatusPill, cx } from "@/components/ui";
import { requestNow } from "@/lib/clock";
import { getLedger } from "@/lib/data/ledger";
import { formatAgo, formatHold, formatMoney, formatPct, formatTct } from "@/lib/domain/format";
import { valueInventory } from "@/lib/domain/stats";
import { watchSignal } from "@/lib/domain/watch";

const DAY = 86_400_000;
const SHARE_COLORS = ["var(--text)", "var(--sell)", "var(--accent)", "var(--buy)", "var(--loss)", "#2f9e8f", "var(--faint)"];

export default async function InventoryPage() {
  const ledger = await getLedger();
  const { fifo, prices, watchlist, connection } = ledger;
  const now = requestNow().getTime();
  const inv = valueInventory(fifo.openPositions, prices);
  const rows = [...inv.rows].sort((a, b) => (b.value ?? b.cost) - (a.value ?? a.cost));
  const aging = rows.filter((r) => now - Date.parse(r.oldestBuyAt) > 2 * DAY);
  const below = rows.filter((r) => r.unrealized !== null && r.unrealized < 0);
  const watchByKey = new Map(watchlist.map((w) => [w.item_key, w]));

  const total = inv.value || 1;
  const top = rows.slice(0, 6);
  const rest = rows.slice(6);
  const share = [
    ...top.map((r, i) => ({ key: r.itemKey, name: r.itemName, pct: ((r.value ?? r.cost) / total) * 100, color: SHARE_COLORS[i] })),
    ...(rest.length ? [{ key: "other", name: `Other ${rest.length} items`, pct: (rest.reduce((s, r) => s + (r.value ?? r.cost), 0) / total) * 100, color: SHARE_COLORS[6] }] : []),
  ];
  const biggest = share[0];

  const ready = rows
    .map((r) => {
      const w = watchByKey.get(r.itemKey);
      if (!w || w.sell_target === null || r.market === null || r.market < w.sell_target) return null;
      return { row: r, target: w.sell_target, profit: (w.sell_target - r.avgCost) * r.quantity };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (rows.length === 0 && fifo.unmatchedSells.length === 0) {
    return (
      <>
        <Hero active="inventory" title="Inventory" subtitle="Unsold stock at live Torn market prices" />
        <main className="p-6">
          <EmptyState title="Nothing in stock" body="Everything you've bought has been sold. New buys show up here with their live market value." />
        </main>
      </>
    );
  }

  return (
    <>
      <Hero
        active="inventory"
        title="Inventory"
        subtitle={`Unsold stock at live Torn market prices · ${connection?.lastSyncedAt ? `prices updated ${formatAgo(connection.lastSyncedAt)}` : "connect the Torn API for live prices"}`}
      />
      <main className="flex flex-col gap-3.5 px-6 pb-7 pt-[22px]">
        <section aria-label="Inventory totals" className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3">
          <Kpi label="Cost basis" value={formatMoney(inv.cost, { compact: true })} delta={`${rows.length} items`} />
          <Kpi label="Market value · live" value={formatMoney(inv.value, { compact: true })} delta={formatMoney(inv.unrealized, { compact: true, signed: true })} highlight />
          <Kpi label="Unrealized profit" value={formatMoney(inv.unrealized, { compact: true, signed: true })} delta={inv.cost ? formatPct(inv.unrealized / inv.cost, { signed: true }) : undefined} tone={inv.unrealized >= 0 ? "up" : "down"} />
          <Kpi label="Held over 2 days" value={`${aging.length} item${aging.length === 1 ? "" : "s"}`} delta={formatMoney(aging.reduce((s, r) => s + (r.value ?? r.cost), 0), { compact: true })} tone="warn" />
          <Kpi label="Below cost" value={`${below.length} item${below.length === 1 ? "" : "s"}`} delta={formatMoney(below.reduce((s, r) => s + (r.unrealized ?? 0), 0), { compact: true })} tone="down" />
        </section>

        <div className="flex flex-wrap gap-3.5">
          <Card label="Where your money sits" className="flex-[2_1_560px] gap-4">
            <CardHeader title="Where your money sits" right={<span className="text-[13px] text-muted">Share of {formatMoney(inv.value, { compact: true })}</span>} />
            <ShareBar parts={share} label={biggest ? `${biggest.name} is ${biggest.pct.toFixed(0)}% of inventory value` : "Inventory share"} />
            <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-x-[18px] gap-y-2">
              {share.map((s) => (
                <div key={s.key} className="flex items-center gap-2 text-[13px]">
                  <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: s.color }} />
                  <span className="min-w-0 flex-1 truncate text-muted">{s.name}</span>
                  <span className="num">{s.pct.toFixed(1)}%</span>
                </div>
              ))}
            </div>
            {biggest && biggest.pct > 40 && rows[0].market !== null && (
              <p className="rounded-[14px] bg-inset px-3.5 py-3 text-[13.5px] leading-normal text-muted">
                {biggest.name} is {biggest.pct.toFixed(0)}% of your stock. A 1% move in its price shifts your inventory value by about{" "}
                <strong className="font-semibold text-text">{formatMoney((rows[0].value ?? 0) * 0.01, { compact: true })}</strong>.
              </p>
            )}
          </Card>

          <Card label="Ready to sell" className="flex-[1_1_320px]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[20px] font-medium tracking-tight">Ready to sell</h2>
              {ready.length > 0 && <AccentChip>{ready.length} in window</AccentChip>}
            </div>
            {ready.length === 0 && <p className="text-[13.5px] text-muted">Nothing you hold has reached its sell target. Set targets on the watchlist.</p>}
            {ready.map(({ row, target, profit }) => (
              <div key={row.itemKey} className="flex items-center gap-3 rounded-2xl bg-inset p-3">
                <Initials name={row.itemName} round />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-semibold">{row.itemName}</span>
                  <span className="text-[12.5px] text-muted">
                    {row.quantity.toLocaleString("en-US")} at ≥ {formatMoney(target)} · market {formatMoney(row.market ?? 0)}
                  </span>
                </div>
                <span className="num font-semibold text-profit">{formatMoney(profit, { compact: true, signed: true })}</span>
              </div>
            ))}
            {ready.length > 1 && (
              <div className="flex justify-between text-[13.5px]">
                <span className="text-muted">If all sell at your targets</span>
                <strong className="num font-semibold text-profit">{formatMoney(ready.reduce((s, r) => s + r.profit, 0), { compact: true, signed: true })}</strong>
              </div>
            )}
            <Link href="/watchlist" className={cx(btn("primary"), "mt-auto")}>
              Open watchlist
            </Link>
          </Card>
        </div>

        <Card label="Open positions">
          <CardHeader title="Open positions" subtitle="Sorted by market value · FIFO lots" />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] border-collapse text-[13.5px]">
              <thead>
                <tr className="text-left text-[12.5px] text-muted">
                  <th className="py-2.5 pr-2 font-medium">Item</th>
                  <th className="px-2 text-right font-medium">Qty</th>
                  <th className="px-2 text-right font-medium">Avg cost</th>
                  <th className="px-2 text-right font-medium">Market now</th>
                  <th className="px-2 text-right font-medium">Value</th>
                  <th className="px-2 text-right font-medium">Unrealized</th>
                  <th className="px-2 text-right font-medium">Oldest lot</th>
                  <th className="pl-2 text-right font-medium">Signal</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const age = now - Date.parse(r.oldestBuyAt);
                  const w = watchByKey.get(r.itemKey);
                  const sig = w ? watchSignal({ buyTarget: w.buy_target, sellTarget: w.sell_target }, r.market) : null;
                  return (
                    <tr key={r.itemKey} className="border-t border-line">
                      <td className="py-2.5 pr-2">
                        <Link href={`/items/${encodeURIComponent(r.itemKey)}`} className="flex items-center gap-2.5 font-semibold">
                          <Initials name={r.itemName} round />
                          {r.itemName}
                        </Link>
                      </td>
                      <td className="num px-2 text-right text-muted">{r.quantity.toLocaleString("en-US")}</td>
                      <td className="num px-2 text-right text-muted">{formatMoney(r.avgCost)}</td>
                      <td className="num px-2 text-right">{r.market === null ? "—" : formatMoney(r.market)}</td>
                      <td className="num px-2 text-right font-semibold">{r.value === null ? formatMoney(r.cost, { compact: true }) : formatMoney(r.value, { compact: true })}</td>
                      <td className={cx("num px-2 text-right font-semibold", r.unrealized === null ? "text-faint" : r.unrealized >= 0 ? "text-profit" : "text-loss")}>
                        {r.unrealized === null ? "no price" : formatMoney(r.unrealized, { compact: true, signed: true })}
                        {r.unrealized !== null && r.cost > 0 && <span className="ml-1 font-normal text-faint">{formatPct(r.unrealized / r.cost, { signed: true })}</span>}
                      </td>
                      <td className={cx("num px-2 text-right", age > 2 * DAY ? "text-warn" : "text-muted")}>{formatHold(age)}</td>
                      <td className="pl-2 text-right">
                        {r.unrealized !== null && r.unrealized < 0 ? <StatusPill tone="loss">Below cost</StatusPill> : sig ? <SignalPill status={sig.status} /> : <StatusPill tone="hold">Hold</StatusPill>}
                      </td>
                    </tr>
                  );
                })}
                <tr className="border-t border-line-strong">
                  <td className="py-3 pr-2 font-semibold">Total · {rows.length} items</td>
                  <td />
                  <td className="num px-2 text-right text-muted">{formatMoney(inv.cost, { compact: true })}</td>
                  <td />
                  <td className="num px-2 text-right font-semibold">{formatMoney(inv.value, { compact: true })}</td>
                  <td className={cx("num px-2 text-right font-semibold", inv.unrealized >= 0 ? "text-profit" : "text-loss")}>{formatMoney(inv.unrealized, { compact: true, signed: true })}</td>
                  <td />
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
        </Card>

        {fifo.unmatchedSells.length > 0 && (
          <section id="unmatched" aria-label="Sales with no recorded purchase" className="flex flex-col gap-3 rounded-[22px] border border-card-border bg-card p-5">
            <CardHeader
              title={`${fifo.unmatchedSells.length} sale${fifo.unmatchedSells.length === 1 ? " has" : "s have"} no recorded purchase`}
              subtitle="Left out of profit until you add the buy, or mark the stock as already owned (matched at the sale price, so no profit is counted)."
            />
            <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-2.5">
              {[...fifo.unmatchedSells]
                .sort((a, b) => b.at.localeCompare(a.at))
                .slice(0, 12)
                .map((u) => (
                  <div key={u.sellId} className="flex flex-col gap-2.5 rounded-2xl bg-inset p-3.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold">{u.itemName}</span>
                      <span className="num text-[13px]">{formatMoney(u.quantity * u.sellUnitPrice, { compact: true })}</span>
                    </div>
                    <span className="text-[12.5px] text-muted">
                      {u.quantity.toLocaleString("en-US")} × {formatMoney(u.sellUnitPrice)} · sold {formatTct(u.at, "datetime")} TCT
                    </span>
                    <div className="flex gap-2">
                      <Link
                        href={`/trades?add=1&ttype=buy&item=${encodeURIComponent(u.itemName)}&qty=${u.quantity}&at=${encodeURIComponent(new Date(Date.parse(u.at) - 60_000).toISOString())}`}
                        className={btn("primary", "sm")}
                      >
                        Add missing buy
                      </Link>
                      <form action={markAlreadyOwned}>
                        <input type="hidden" name="sellId" value={u.sellId} />
                        <input type="hidden" name="quantity" value={u.quantity} />
                        <button type="submit" className={btn("outline", "sm")}>
                          Already owned
                        </button>
                      </form>
                    </div>
                  </div>
                ))}
            </div>
          </section>
        )}
      </main>
    </>
  );
}
