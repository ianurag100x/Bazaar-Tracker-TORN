import Link from "next/link";
import { LineArea, RateBars } from "@/components/charts";
import { Refresh, Trend, Check, Download } from "@/components/icons";
import { Hero } from "@/components/shell/Hero";
import { Initials, SignalPill } from "@/components/bits";
import { AccentChip, btn, Card, CardHeader, EmptyState, Kpi, Segmented } from "@/components/ui";
import { after } from "next/server";
import { requestNow } from "@/lib/clock";
import { getLedger } from "@/lib/data/ledger";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSyncDue } from "@/lib/torn/logCursor";
import { syncUser } from "@/lib/torn/sync";
import { formatAgo, formatHold, formatMoney, formatPct, formatTct } from "@/lib/domain/format";
import { aggregate, dailyProfit, dailyWinRate, goalPace, itemBreakdown, valueInventory } from "@/lib/domain/stats";
import type { Flip } from "@/lib/domain/types";
import { watchSignal } from "@/lib/domain/watch";

export const maxDuration = 60; // room for the on-open sync scheduled with after()

const RANGES = { "7": 7, "30": 30, "90": 90, all: 0 } as const;
type RangeKey = keyof typeof RANGES;
const DAY = 86_400_000;

function startOfUtcDay(t: number) {
  const d = new Date(t);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  const rangeKey: RangeKey = typeof sp.range === "string" && sp.range in RANGES ? (sp.range as RangeKey) : "30";
  const ledger = await getLedger();
  const { fifo, prices, watchlist, profile, connection, trades } = ledger;
  const now = requestNow();

  // Opening the dashboard on a stale ledger starts a sync after the response is sent
  // (works even without pg_cron); syncUser claims the row, so it never runs twice at once.
  if (connection && isSyncDue({ paused: connection.paused, lastSyncedAt: connection.lastSyncedAt, intervalMinutes: connection.intervalMinutes }, now.getTime())) {
    const userId = ledger.user.id;
    after(async () => {
      try {
        await syncUser(userId, createAdminClient());
      } catch {
        // Missing service key etc. — the sync page shows configuration problems.
      }
    });
  }

  if (trades.length === 0) {
    return (
      <>
        <Hero active="overview" />
        <main className="p-6">
          <EmptyState
            title="No trades yet"
            body="Connect your Torn API key to sync trades automatically, import your old tracker backup, or paste a trade log."
            action={
              <Link href="/sync" className={btn("primary")}>
                Go to Import &amp; sync
              </Link>
            }
          />
        </main>
      </>
    );
  }

  const firstFlip = fifo.flips.reduce((m, f) => Math.min(m, Date.parse(f.sellAt)), now.getTime());
  const days = RANGES[rangeKey] || Math.max(1, Math.ceil((now.getTime() - startOfUtcDay(firstFlip)) / DAY) + 1);
  const from = new Date(startOfUtcDay(now.getTime()) - (days - 1) * DAY);
  const prevFrom = new Date(from.getTime() - days * DAY);
  const period = aggregate(fifo.flips, { from, to: now });
  const previous = aggregate(fifo.flips, { from: prevFrom, to: new Date(from.getTime() - 1) });
  const change = previous.profit !== 0 ? (period.profit - previous.profit) / Math.abs(previous.profit) : null;
  const series = dailyProfit(fifo.flips, from, now);
  const prevSeries = rangeKey === "all" ? undefined : dailyProfit(fifo.flips, prevFrom, new Date(from.getTime() - 1)).map((d) => d.cumulative);
  const periodFlips = fifo.flips.filter((f) => Date.parse(f.sellAt) >= from.getTime());

  const last30 = aggregate(fifo.flips, { from: new Date(now.getTime() - 30 * DAY) });
  const last90 = aggregate(fifo.flips, { from: new Date(now.getTime() - 90 * DAY) });
  const winBars = dailyWinRate(fifo.flips, 14, now);
  const lossDays = series.filter((d) => d.profit < 0).length;
  const bestHour = bestSellHour(periodFlips);
  const items = itemBreakdown(periodFlips);

  const inv = valueInventory(fifo.openPositions, prices);
  const aging = inv.rows.filter((r) => now.getTime() - Date.parse(r.oldestBuyAt) > 2 * DAY);
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const mtd = aggregate(fifo.flips, { from: monthStart });
  const pace = profile.monthly_goal ? goalPace(mtd.profit, profile.monthly_goal, now, last30.profit / 30) : null;
  const monthName = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(now);

  const watchByKey = new Map(watchlist.map((w) => [w.item_key, w]));
  const review = reviewQueue(ledger.fifo.unmatchedSells, inv.rows, ledger.reviewCount, now);

  return (
    <>
      <Hero active="overview" />
      <main className="flex flex-col gap-4 px-6 pb-7 pt-[22px]">
        <div className="flex flex-wrap gap-4">
          <Card label="Realized profit" className="flex-[2_1_560px]">
            <div className="flex items-center justify-between gap-2.5">
              <span className="flex items-center gap-2 text-[13.5px] text-muted">
                <span className="flex size-7 items-center justify-center rounded-full bg-accent text-accent-ink">
                  <Trend className="size-[15px]" />
                </span>
                Realized profit
              </span>
              <Segmented
                label="Date range"
                options={(Object.keys(RANGES) as RangeKey[]).map((k) => ({ label: k === "all" ? "All" : `${k}D`, href: `/?range=${k}`, active: k === rangeKey }))}
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[46px] leading-none tracking-tight">{formatMoney(period.profit, { compact: true })}</span>
              {change !== null && (
                <span className={`rounded-full bg-inset px-2.5 py-1 text-[13px] font-semibold ${change >= 0 ? "text-profit" : "text-loss"}`}>
                  {change >= 0 ? "↑" : "↓"} {formatPct(Math.abs(change))}
                </span>
              )}
            </div>
            <span className="text-[14px] text-muted">
              {rangeKey === "all" ? "All time" : `Last ${days} days`} · avg <strong className="font-semibold text-text">{formatMoney(period.profit / days, { compact: true })}</strong> per day
              {change !== null && (
                <>
                  {" "}
                  · {period.profit >= previous.profit ? "up" : "down"} <strong className="font-semibold text-text">{formatMoney(Math.abs(period.profit - previous.profit), { compact: true })}</strong> on the previous period
                </>
              )}
            </span>
            <LineArea
              values={series.map((d) => d.cumulative)}
              prev={prevSeries}
              label={`Cumulative profit over the period, ending at ${formatMoney(period.profit, { compact: true })}`}
            />
            <div className="flex justify-between text-[11px] text-faint num">
              <span>{formatTct(from, "date")}</span>
              <span>{formatTct(new Date((from.getTime() + now.getTime()) / 2), "date")}</span>
              <span>{formatTct(now, "date")}</span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-[12.5px] text-muted">
              <span className="flex items-center gap-1.5">
                <span className="h-[3px] w-4 rounded" style={{ background: "var(--chart-line)" }} />
                This period
              </span>
              {prevSeries && (
                <span className="flex items-center gap-1.5">
                  <span className="w-4 border-t-2 border-dashed" style={{ borderColor: "var(--chart-prev)" }} />
                  Previous period
                </span>
              )}
              {pace && profile.monthly_goal && (
                <span className="ml-auto flex items-center gap-2 rounded-full bg-inset px-2.5 py-1 text-text">
                  {monthName} goal <strong className="num font-semibold">{formatMoney(mtd.profit, { compact: true })}</strong> of {formatMoney(profile.monthly_goal, { compact: true })}
                  {pace.status !== "done" && <> · needs {formatMoney(pace.neededPerDay, { compact: true })}/day</>}
                  <AccentChip>{pace.status === "done" ? "Done" : pace.status === "behind" ? "Behind pace" : pace.status === "ahead" ? "Ahead" : "On track"}</AccentChip>
                </span>
              )}
            </div>
          </Card>

          <Card label="Win rate" className="flex-[1_1_320px]">
            <div className="flex items-center justify-between gap-2.5">
              <span className="flex items-center gap-2 text-[13.5px] text-muted">
                <span className="flex size-7 items-center justify-center rounded-full bg-accent text-accent-ink">
                  <Check className="size-[15px]" />
                </span>
                Win rate
              </span>
              <span className="text-[13px] text-muted">
                90-day avg <strong className="font-semibold text-text">{formatPct(last90.winRate, { digits: 0 })}</strong>
              </span>
            </div>
            <div className="flex items-end justify-between gap-3">
              <div className="flex flex-col gap-1.5">
                <span className="text-[46px] leading-none tracking-tight">{formatPct(period.winRate, { digits: 0 })}</span>
                <span className="text-[13px] text-muted">
                  {period.winCount} of {period.flipCount} flips profitable
                </span>
              </div>
              <RateBars values={winBars} label="Daily win rate for the last 14 days" />
            </div>
            <div className="mt-auto grid grid-cols-3 gap-2 rounded-2xl bg-inset p-3.5">
              <MiniStat label="Best hour" value={bestHour === null ? "—" : `${String(bestHour).padStart(2, "0")}:00 TCT`} />
              <MiniStat label="Best item" value={items[0]?.itemName ?? "—"} />
              <MiniStat label="Loss days" value={String(lossDays)} />
            </div>
          </Card>
        </div>

        <section aria-label="Key numbers" className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3">
          <Kpi label="Flips closed" value={period.flipCount.toLocaleString("en-US")} delta={delta(period.flipCount - previous.flipCount)} tone={period.flipCount >= previous.flipCount ? "up" : "down"} />
          <Kpi label="Units sold" value={compactCount(period.unitsSold)} />
          <Kpi label="ROI on cost" value={formatPct(period.roi)} delta={`on ${formatMoney(period.cost, { compact: true })}`} />
          <Kpi label="Avg hold" value={formatHold(period.avgHoldMs)} />
          <Kpi label="Open positions" value={String(inv.rows.length)} delta={aging.length ? `${aging.length} aging` : undefined} tone="warn" />
          <Kpi label="Inventory · live value" value={formatMoney(inv.value, { compact: true })} delta={formatMoney(inv.unrealized, { compact: true, signed: true })} highlight />
        </section>

        <div className="flex flex-wrap items-start gap-4">
          <Card label="Top items" className="flex-[2_1_600px]">
            <CardHeader
              title="Top items"
              subtitle={`Ranked by realized profit · ${rangeKey === "all" ? "all time" : `last ${days} days`}`}
              right={
                <a href="/api/export/trades.csv" className={btn("primary", "sm")}>
                  <Download className="size-3.5" /> Export CSV
                </a>
              }
            />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-[13.5px]">
                <thead>
                  <tr className="text-left text-[12.5px] text-muted">
                    <th className="py-2.5 pr-2 font-medium">Item</th>
                    <th className="px-2 py-2.5 text-right font-medium">Flips</th>
                    <th className="px-2 py-2.5 text-right font-medium">Units</th>
                    <th className="px-2 py-2.5 text-right font-medium">Avg buy</th>
                    <th className="px-2 py-2.5 text-right font-medium">Avg sell</th>
                    <th className="px-2 py-2.5 text-right font-medium">Profit</th>
                    <th className="px-2 py-2.5 text-right font-medium">ROI</th>
                    <th className="py-2.5 pl-2 text-right font-medium">Signal</th>
                  </tr>
                </thead>
                <tbody>
                  {items.slice(0, 8).map((it) => {
                    const w = watchByKey.get(it.itemKey);
                    const sig = w ? watchSignal({ buyTarget: w.buy_target, sellTarget: w.sell_target }, prices[it.itemKey] ?? null) : null;
                    return (
                      <tr key={it.itemKey} className="border-t border-line">
                        <td className="py-2.5 pr-2">
                          <Link href={`/items/${encodeURIComponent(it.itemKey)}`} className="flex items-center gap-2.5 font-semibold">
                            <Initials name={it.itemName} />
                            {it.itemName}
                          </Link>
                        </td>
                        <td className="num px-2 text-right text-muted">{it.flips}</td>
                        <td className="num px-2 text-right text-muted">{it.units.toLocaleString("en-US")}</td>
                        <td className="num px-2 text-right text-muted">{formatMoney(it.avgBuy)}</td>
                        <td className="num px-2 text-right text-muted">{formatMoney(it.avgSell)}</td>
                        <td className={`num px-2 text-right font-semibold ${it.profit >= 0 ? "text-profit" : "text-loss"}`}>{formatMoney(it.profit, { compact: true, signed: true })}</td>
                        <td className="num px-2 text-right text-muted">{formatPct(it.roi)}</td>
                        <td className="pl-2 text-right">{sig ? <SignalPill status={sig.status} /> : <span className="text-[12px] text-faint">Not watched</span>}</td>
                      </tr>
                    );
                  })}
                  {items.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-muted">
                        No flips closed in this period.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-3">
            <Card label="Needs your review">
              <div className="flex items-center justify-between gap-2.5">
                <h2 className="text-[20px] font-medium tracking-tight">Needs your review</h2>
                {review.length > 0 && <AccentChip>{review.length} waiting</AccentChip>}
              </div>
              {review.length === 0 && <p className="text-[13.5px] text-muted">Nothing to check. Every sale is matched and every log line was read.</p>}
              {review.map((r) => (
                <div key={r.key} className="flex flex-col gap-2.5 rounded-2xl bg-inset p-3">
                  <div className="flex items-center gap-2.5">
                    <Initials name={r.title} round />
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="font-semibold">{r.title}</span>
                      <span className="truncate text-[12.5px] text-muted">{r.desc}</span>
                    </div>
                    <Link href={r.href} className={btn("outline", "sm")}>
                      Review
                    </Link>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <AccentChip>{r.tag}</AccentChip>
                    <span className="num text-[12.5px] font-medium">{r.stake}</span>
                  </div>
                </div>
              ))}
            </Card>

            <section aria-label="Torn API sync" className="flex items-center gap-3 rounded-[22px] bg-primary px-[18px] py-4 text-primary-ink">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink">
                <Refresh className="size-[18px]" />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-semibold">{connection ? `Torn API · ${connection.paused ? "paused" : connection.status === "ok" ? "connected" : "needs attention"}` : "Torn API not connected"}</span>
                <span className="text-[12.5px] opacity-75">{connection ? `Synced ${formatAgo(connection.lastSyncedAt, now)}` : "Add your key to sync trades automatically"}</span>
              </div>
              <Link href="/sync" className="flex min-h-[38px] items-center rounded-full bg-card px-3.5 text-[13px] font-semibold text-text">
                {connection ? "Open" : "Connect"}
              </Link>
            </section>
          </div>
        </div>
      </main>
    </>
  );
}

function bestSellHour(flips: Flip[]): number | null {
  if (flips.length === 0) return null;
  const byHour = new Array<number>(24).fill(0);
  for (const f of flips) byHour[new Date(f.sellAt).getUTCHours()] += f.profit;
  let best = 0;
  for (let h = 1; h < 24; h++) if (byHour[h] > byHour[best]) best = h;
  return best;
}

function reviewQueue(
  unmatched: { sellId: string; itemName: string; quantity: number; sellUnitPrice: number; at: string }[],
  rows: { itemKey: string; itemName: string; oldestBuyAt: string; unrealized: number | null }[],
  reviewCount: number,
  now: Date,
) {
  const out: { key: string; title: string; desc: string; tag: string; stake: string; href: string }[] = [];
  for (const u of [...unmatched].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 2)) {
    out.push({
      key: `u-${u.sellId}`,
      title: u.itemName,
      desc: `Sold ${u.quantity.toLocaleString("en-US")} with no buy on record`,
      tag: "Unmatched sell",
      stake: formatMoney(u.quantity * u.sellUnitPrice, { compact: true }),
      href: "/inventory#unmatched",
    });
  }
  for (const r of rows.filter((x) => x.unrealized !== null && x.unrealized < 0 && now.getTime() - Date.parse(x.oldestBuyAt) > 2 * DAY).slice(0, 1)) {
    out.push({ key: `c-${r.itemKey}`, title: r.itemName, desc: `Held since ${formatTct(r.oldestBuyAt, "date")}, now below what you paid`, tag: "Below cost", stake: formatMoney(r.unrealized ?? 0, { compact: true }), href: `/items/${encodeURIComponent(r.itemKey)}` });
  }
  if (reviewCount > 0) out.push({ key: "sync", title: "Sync review", desc: `${reviewCount} log ${reviewCount === 1 ? "entry" : "entries"} couldn't be read`, tag: "Needs fixing", stake: `${reviewCount} rows`, href: "/sync#review" });
  return out;
}

function delta(n: number) {
  if (n === 0) return undefined;
  return `${n > 0 ? "↗" : "↘"} ${Math.abs(n).toLocaleString("en-US")}`;
}

function compactCount(n: number) {
  return n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1)}K` : n.toLocaleString("en-US");
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-[12px] text-muted">{label}</span>
      <span className="truncate font-semibold">{value}</span>
    </div>
  );
}
