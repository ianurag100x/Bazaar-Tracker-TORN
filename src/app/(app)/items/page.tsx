import Link from "next/link";
import { Initials, SignalPill } from "@/components/bits";
import { Hero } from "@/components/shell/Hero";
import { Card, EmptyState, cx } from "@/components/ui";
import { getLedger } from "@/lib/data/ledger";
import { formatMoney, formatPct, formatTct } from "@/lib/domain/format";
import { itemBreakdown } from "@/lib/domain/stats";
import { watchSignal } from "@/lib/domain/watch";

export default async function ItemsPage() {
  const { trades, fifo, prices, watchlist } = await getLedger();
  const breakdown = new Map(itemBreakdown(fifo.flips).map((r) => [r.itemKey, r]));
  const held = new Map(fifo.openPositions.map((p) => [p.itemKey, p]));
  const watchByKey = new Map(watchlist.map((w) => [w.item_key, w]));
  const items = new Map<string, { key: string; name: string; last: string; count: number }>();
  for (const t of trades) {
    const it = items.get(t.itemKey) ?? { key: t.itemKey, name: t.itemName, last: t.occurredAt, count: 0 };
    it.count += 1;
    if (t.occurredAt > it.last) it.last = t.occurredAt;
    it.name = t.itemName;
    items.set(t.itemKey, it);
  }
  const list = [...items.values()].sort((a, b) => b.last.localeCompare(a.last));

  return (
    <>
      <Hero active="items" title="Items & prices" subtitle={`${list.length} items you've traded · market prices from Torn`} />
      <main className="px-6 pb-7 pt-[22px]">
        {list.length === 0 ? (
          <EmptyState title="No items yet" body="Items appear here once you have trades." />
        ) : (
          <Card label="Items">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-[13.5px]">
                <thead>
                  <tr className="text-left text-[12.5px] text-muted">
                    <th className="py-2.5 pr-2 font-medium">Item</th>
                    <th className="px-2 text-right font-medium">Market</th>
                    <th className="px-2 text-right font-medium">Held</th>
                    <th className="px-2 text-right font-medium">Realized profit</th>
                    <th className="px-2 text-right font-medium">ROI</th>
                    <th className="px-2 text-right font-medium">Trades</th>
                    <th className="px-2 text-right font-medium">Last trade</th>
                    <th className="pl-2 text-right font-medium">Watch</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((it) => {
                    const b = breakdown.get(it.key);
                    const h = held.get(it.key);
                    const w = watchByKey.get(it.key);
                    const sig = w ? watchSignal({ buyTarget: w.buy_target, sellTarget: w.sell_target }, prices[it.key] ?? null) : null;
                    return (
                      <tr key={it.key} className="border-t border-line">
                        <td className="py-2.5 pr-2">
                          <Link href={`/items/${encodeURIComponent(it.key)}`} className="flex items-center gap-2.5 font-semibold hover:underline">
                            <Initials name={it.name} round />
                            {it.name}
                          </Link>
                        </td>
                        <td className="num px-2 text-right">{prices[it.key] ? formatMoney(prices[it.key]) : "—"}</td>
                        <td className="num px-2 text-right text-muted">{h ? h.quantity.toLocaleString("en-US") : "—"}</td>
                        <td className={cx("num px-2 text-right font-semibold", !b ? "text-faint" : b.profit >= 0 ? "text-profit" : "text-loss")}>
                          {b ? formatMoney(b.profit, { compact: true, signed: true }) : "—"}
                        </td>
                        <td className="num px-2 text-right text-muted">{b ? formatPct(b.roi) : "—"}</td>
                        <td className="num px-2 text-right text-muted">{it.count}</td>
                        <td className="px-2 text-right text-muted">{formatTct(it.last, "date")}</td>
                        <td className="pl-2 text-right">{sig ? <SignalPill status={sig.status} /> : <span className="text-[12px] text-faint">—</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </main>
    </>
  );
}
