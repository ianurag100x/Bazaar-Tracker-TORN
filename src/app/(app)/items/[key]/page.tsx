import Link from "next/link";
import { notFound } from "next/navigation";
import { SignalPill } from "@/components/bits";
import { PriceChart } from "@/components/charts";
import { Plus } from "@/components/icons";
import { WatchForm } from "@/components/forms";
import { Hero } from "@/components/shell/Hero";
import { btn, Card, CardHeader, Kpi, Segmented, cx } from "@/components/ui";
import { requestNow } from "@/lib/clock";
import { fetchAll, getLedger } from "@/lib/data/ledger";
import { formatHold, formatMoney, formatPct, formatTct } from "@/lib/domain/format";
import { aggregate } from "@/lib/domain/stats";
import { watchSignal } from "@/lib/domain/watch";
import { createClient } from "@/lib/supabase/server";

const PERIODS = { "7": 7, "30": 30, "90": 90 } as const;
type PeriodKey = keyof typeof PERIODS;

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export default async function ItemPage({ params, searchParams }: PageProps<"/items/[key]">) {
  const { key: rawKey } = await params;
  const sp = await searchParams;
  const key = decodeURIComponent(rawKey);
  const periodKey: PeriodKey = typeof sp.period === "string" && sp.period in PERIODS ? (sp.period as PeriodKey) : "30";
  const days = PERIODS[periodKey];

  const ledger = await getLedger();
  const trades = ledger.trades.filter((t) => t.itemKey === key);
  const watch = ledger.watchlist.find((w) => w.item_key === key);
  const tornId = ledger.itemIds[key] ?? trades.find((t) => t.tornItemId)?.tornItemId ?? watch?.torn_item_id ?? null;
  if (trades.length === 0 && !watch && tornId === null) notFound();

  const name = trades.at(-1)?.itemName ?? watch?.item_name ?? key;
  const market = ledger.prices[key] ?? null;
  const now = requestNow().getTime();
  const from = now - days * 86_400_000;

  const supabase = await createClient();
  // Up to 90 days of hourly snapshots (~2160 rows): page past the 1000-row cap.
  const priceRows = tornId
    ? await fetchAll<{ captured_at: string; market_price: number }>((a, b) =>
        supabase.from("item_prices").select("captured_at, market_price").eq("torn_item_id", tornId).gte("captured_at", new Date(from).toISOString()).order("captured_at").range(a, b),
      )
    : [];

  const flips = ledger.fifo.flips.filter((f) => f.itemKey === key);
  const period = aggregate(flips, { from: new Date(from) });
  const recent = [...flips].sort((a, b) => b.sellAt.localeCompare(a.sellAt)).slice(0, 8);
  const position = ledger.fifo.openPositions.find((p) => p.itemKey === key);
  const inPeriod = trades.filter((t) => Date.parse(t.occurredAt) >= from);
  const sig = watch ? watchSignal({ buyTarget: watch.buy_target, sellTarget: watch.sell_target }, market) : null;
  const medSell = median(flips.slice(-60).map((f) => f.gross / f.quantity));
  const suggestedBuy = watch?.buy_target ?? (medSell ? Math.floor(medSell * 0.984) : null);
  const avgBuy = period.flipCount ? period.cost / period.unitsSold : null;
  const avgSell = period.flipCount ? period.gross / period.unitsSold : null;

  return (
    <>
      <Hero
        active="items"
        title={name}
        subtitle={[market ? `Market ${formatMoney(market)}` : "No market price yet", watch ? "on your watchlist" : null].filter(Boolean).join(" · ")}
      />
      <main className="flex flex-col gap-3.5 px-6 pb-7 pt-[22px]">
        <div className="flex flex-wrap gap-3.5">
          <Card label="Price history" className="flex-[2_1_600px]">
            <CardHeader
              title="Price history and your trades"
              subtitle="Torn market price · every buy and sell you made"
              right={
                <Segmented
                  label="Period"
                  options={(Object.keys(PERIODS) as PeriodKey[]).map((k) => ({ label: `${k}D`, href: `/items/${encodeURIComponent(key)}?period=${k}`, active: k === periodKey }))}
                />
              }
            />
            <PriceChart
              series={(priceRows ?? []).map((p) => ({ t: Date.parse(p.captured_at), price: Number(p.market_price) }))}
              buys={inPeriod.filter((t) => t.type === "buy").map((t) => ({ t: Date.parse(t.occurredAt), price: t.unitPrice }))}
              sells={inPeriod.filter((t) => t.type === "sell").map((t) => ({ t: Date.parse(t.occurredAt), price: t.unitPrice }))}
              buyTarget={watch?.buy_target ?? null}
              sellTarget={watch?.sell_target ?? null}
              label={`${name} market price and your trades over ${days} days`}
            />
            <div className="flex flex-wrap gap-4 text-[12.5px] text-muted">
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-4 bg-text" />
                Market price
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-[9px] rounded-full bg-buy" />
                Your buys
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-[9px] rounded-[2px] bg-sell" />
                Your sells
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-4 border-t-2 border-dashed border-faint" />
                Your targets
              </span>
            </div>
          </Card>

          <Card label="Targets and alerts" className="flex-[1_1_320px] gap-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[20px] font-medium tracking-tight">Targets &amp; alerts</h2>
              {sig && <SignalPill status={sig.status} />}
            </div>
            {sig && sig.status === "watching" && sig.distance !== null && sig.nearest && (
              <div className="flex flex-col gap-2 rounded-[14px] bg-inset px-3.5 py-3">
                <span className="flex justify-between text-[13px]">
                  <span className="text-muted">Market to {sig.nearest} target</span>
                  <strong className="num font-semibold">{formatMoney(sig.distance)} away</strong>
                </span>
                <div className="h-2 rounded-full" style={{ background: "repeating-linear-gradient(135deg, var(--line-strong) 0 1px, var(--card) 1px 7px)" }}>
                  <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round(sig.progress * 100)}%` }} />
                </div>
              </div>
            )}
            {medSell && suggestedBuy && (
              <p className="rounded-[14px] bg-inset px-3.5 py-3 text-[12.5px] leading-normal text-muted">
                Your median {name} sell is {formatMoney(medSell)}. Buying at or below {formatMoney(suggestedBuy)} keeps the margin around{" "}
                {formatPct((medSell - suggestedBuy) / suggestedBuy)}.
              </p>
            )}
            <WatchForm
              itemName={name}
              fixedItem
              buyTarget={watch?.buy_target ?? null}
              sellTarget={watch?.sell_target ?? null}
              alertInApp={watch?.alert_in_app ?? true}
              alertEmail={watch?.alert_email ?? false}
              submitLabel={watch ? "Save targets" : "Watch this item"}
            />
          </Card>
        </div>

        <section aria-label={`${name} numbers`} className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3">
          <Kpi label={`Realized profit · ${days}D`} value={formatMoney(period.profit, { compact: true, signed: true })} delta={`${period.flipCount} flips`} highlight />
          <Kpi label="Avg buy" value={avgBuy === null ? "—" : formatMoney(avgBuy, { compact: avgBuy > 1e6 })} delta={`${period.unitsSold.toLocaleString("en-US")} units`} />
          <Kpi label="Avg sell" value={avgSell === null ? "—" : formatMoney(avgSell, { compact: avgSell > 1e6 })} delta="after fees" />
          <Kpi label="Margin per unit" value={avgBuy !== null && avgSell !== null ? formatMoney(avgSell - avgBuy) : "—"} delta={period.flipCount ? formatPct(period.roi) : undefined} tone="up" />
          <Kpi label="Avg hold" value={period.flipCount ? formatHold(period.avgHoldMs) : "—"} />
        </section>

        <div className="flex flex-wrap items-start gap-3.5">
          <Card label={`Recent ${name} flips`} className="flex-[2_1_600px]">
            <CardHeader
              title="Recent flips"
              subtitle="Each sale matched to your oldest buy first · TCT"
              right={
                <Link href={`/trades?add=1&item=${encodeURIComponent(name)}`} className={btn("primary", "sm")}>
                  <Plus className="size-3.5" /> Add {name} trade
                </Link>
              }
            />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse text-[13.5px]">
                <thead>
                  <tr className="text-left text-[12.5px] text-muted">
                    <th className="py-2.5 pr-2 font-medium">Bought → sold</th>
                    <th className="px-2 text-right font-medium">Qty</th>
                    <th className="px-2 text-right font-medium">Buy</th>
                    <th className="px-2 text-right font-medium">Sell</th>
                    <th className="px-2 text-right font-medium">Profit</th>
                    <th className="pl-2 text-right font-medium">Held</th>
                  </tr>
                </thead>
                <tbody className="num">
                  {recent.map((f, i) => (
                    <tr key={`${f.sellId}-${f.buyId}-${i}`} className="border-t border-line">
                      <td className="whitespace-nowrap py-2.5 pr-2 text-muted">
                        {formatTct(f.buyAt, "datetime")} → {formatTct(f.sellAt, "datetime")}
                      </td>
                      <td className="px-2 text-right">{f.quantity.toLocaleString("en-US")}</td>
                      <td className="px-2 text-right text-buy-ink">{formatMoney(f.buyUnitPrice)}</td>
                      <td className="px-2 text-right text-sell-ink">{formatMoney(f.sellUnitPrice)}</td>
                      <td className={cx("px-2 text-right font-semibold", f.profit >= 0 ? "text-profit" : "text-loss")}>{formatMoney(f.profit, { compact: true, signed: true })}</td>
                      <td className="pl-2 text-right text-muted">{formatHold(f.holdMs)}</td>
                    </tr>
                  ))}
                  {recent.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center font-sans text-muted">
                        No completed flips for this item yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          <Card label={`Your ${name} position`} className="flex-[1_1_320px]">
            <h2 className="text-[20px] font-medium tracking-tight">Your position</h2>
            {position ? (
              <>
                <div className="flex items-baseline gap-2.5">
                  <span className="text-[32px] tracking-tight">{position.quantity.toLocaleString("en-US")}</span>
                  <span className="text-muted">units at avg {formatMoney(position.avgCost)}</span>
                </div>
                {market !== null && (
                  <>
                    <div className="flex justify-between text-[13.5px]">
                      <span className="text-muted">Worth at market</span>
                      <strong className="num font-semibold">{formatMoney(position.quantity * market, { compact: true })}</strong>
                    </div>
                    <div className="flex justify-between text-[13.5px]">
                      <span className="text-muted">Unrealized</span>
                      <strong className={cx("num font-semibold", position.quantity * market - position.cost >= 0 ? "text-profit" : "text-loss")}>
                        {formatMoney(position.quantity * market - position.cost, { compact: true, signed: true })}
                      </strong>
                    </div>
                  </>
                )}
                <span className="mt-1 text-[12.5px] text-muted">Open lots (sold oldest first)</span>
                {position.lots.map((l) => (
                  <div key={l.buyId} className="flex items-center gap-2.5 rounded-xl bg-inset px-3 py-2.5">
                    <span className="size-2 rounded-full bg-buy" />
                    <span className="flex-1 text-[13px]">{formatTct(l.at, "datetime")}</span>
                    <span className="num text-[13px] text-muted">
                      {l.quantity.toLocaleString("en-US")} × {formatMoney(l.unitPrice)}
                    </span>
                  </div>
                ))}
              </>
            ) : (
              <p className="text-[13.5px] text-muted">You don&apos;t hold any {name} right now.</p>
            )}
          </Card>
        </div>
      </main>
    </>
  );
}
