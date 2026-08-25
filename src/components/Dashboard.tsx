import { useMemo, useState } from 'react';
import { AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts';
import type { Transaction } from '../lib/db';
import { computeFlips, computeAggregateStats, computeItemBreakdown, computeProfitOverTime } from '../lib/stats';
import { formatCoins, formatPercent, formatDateOnly, formatHoldTime } from '../lib/format';
import { Card, EmptyState, Badge } from './ui';

type RangeMode = '7' | '30' | '90' | 'all' | 'custom';

export function Dashboard({ transactions, taxRate }: { transactions: Transaction[]; taxRate: number }) {
  const [range, setRange] = useState<RangeMode>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  // Always FIFO-match against the full history — open positions and unmatched sells reflect current
  // real state regardless of the selected reporting period.
  const { flips: allFlips, openPositions, unmatchedSells } = useMemo(() => computeFlips(transactions, taxRate), [transactions, taxRate]);

  const [rangeStart, rangeEnd] = useMemo(() => {
    const now = Date.now();
    const day = 86_400_000;
    if (range === '7') return [now - 7 * day, now];
    if (range === '30') return [now - 30 * day, now];
    if (range === '90') return [now - 90 * day, now];
    if (range === 'custom') {
      return [
        customFrom ? new Date(customFrom).getTime() : -Infinity,
        customTo ? new Date(customTo).getTime() + day - 1 : Infinity,
      ];
    }
    return [-Infinity, Infinity];
  }, [range, customFrom, customTo]);

  // Period stats are based on when a flip closed (sold), not when it was bought.
  const flips = useMemo(
    () => allFlips.filter((f) => f.sellTimestamp >= rangeStart && f.sellTimestamp <= rangeEnd),
    [allFlips, rangeStart, rangeEnd]
  );

  const stats = useMemo(() => computeAggregateStats(flips, openPositions), [flips, openPositions]);
  const itemBreakdown = useMemo(() => computeItemBreakdown(flips), [flips]);
  const profitOverTime = useMemo(() => computeProfitOverTime(flips), [flips]);

  if (transactions.length === 0) {
    return (
      <EmptyState
        title="No transactions yet"
        body="Import a bazaar log or add a purchase/sale manually to start tracking your flips."
      />
    );
  }

  const topItems = itemBreakdown.slice(0, 8);

  const insights: string[] = [];
  if (itemBreakdown.length > 0) {
    const top = itemBreakdown[0];
    insights.push(`${top.itemName} is your top earner, contributing ${formatCoins(top.totalProfit, { compact: true })} across ${top.flipCount} flip${top.flipCount !== 1 ? 's' : ''}.`);
  }
  if (stats.flipCount > 0) {
    insights.push(`Win rate sits at ${(stats.winRate * 100).toFixed(0)}% across ${stats.flipCount} closed flip${stats.flipCount !== 1 ? 's' : ''}, averaging ${formatCoins(stats.avgProfitPerFlip, { compact: true })} per flip.`);
  }
  if (stats.bestFlip) {
    insights.push(`Biggest single flip: ${stats.bestFlip.quantity.toLocaleString()}x ${stats.bestFlip.itemName} for ${formatCoins(stats.bestFlip.profit, { compact: true })}.`);
  }
  const mostActive = [...itemBreakdown].sort((a, b) => b.flipCount - a.flipCount)[0];
  if (mostActive && mostActive.itemName !== itemBreakdown[0]?.itemName) {
    insights.push(`${mostActive.itemName} sees the most activity, with ${mostActive.flipCount} flips closed.`);
  }
  if (openPositions.length > 0) {
    const biggest = [...openPositions].sort((a, b) => b.cost - a.cost)[0];
    insights.push(`${openPositions.length} item${openPositions.length !== 1 ? 's' : ''} still sitting unsold, largest position ${biggest.itemName} at ${formatCoins(biggest.cost, { compact: true })} cost.`);
  }
  if (unmatchedSells.length > 0) {
    const qty = unmatchedSells.reduce((s, u) => s + u.quantity, 0);
    insights.push(`${unmatchedSells.length} sale${unmatchedSells.length !== 1 ? 's' : ''} (${qty.toLocaleString()}x total) have no matching purchase on record — check the Inventory tab.`);
  }

  return (
    <div className="space-y-6">
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <span className="text-xs font-medium uppercase tracking-wide text-mist-400">Period</span>
        <div className="flex gap-1.5">
          {(['7', '30', '90', 'all'] as const).map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                range === r ? 'border-gold-400 bg-gold-400/10 text-gold-400' : 'border-ink-600 text-mist-400 hover:text-mist-100'
              }`}
            >
              {r === 'all' ? 'All time' : `${r}d`}
            </button>
          ))}
          <button
            onClick={() => setRange('custom')}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              range === 'custom' ? 'border-gold-400 bg-gold-400/10 text-gold-400' : 'border-ink-600 text-mist-400 hover:text-mist-100'
            }`}
          >
            Custom
          </button>
        </div>
        {range === 'custom' && (
          <div className="flex items-center gap-2">
            <input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} className="rounded-lg border border-ink-600 bg-ink-900 px-2 py-1 text-xs text-mist-100 focus:border-gold-400 focus:outline-none" />
            <span className="text-xs text-mist-400">to</span>
            <input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} className="rounded-lg border border-ink-600 bg-ink-900 px-2 py-1 text-xs text-mist-100 focus:border-gold-400 focus:outline-none" />
          </div>
        )}
        <span className="ml-auto text-xs text-mist-400">
          {flips.length} flip{flips.length !== 1 ? 's' : ''} closed in this period
        </span>
      </Card>

      {/* Ticker strip */}
      <div className="flex flex-wrap gap-3">
        <TickerStat label="Realized P&L" value={formatCoins(stats.totalProfit, { compact: true })} tone={stats.totalProfit >= 0 ? 'profit' : 'loss'} />
        <TickerStat label="Overall ROI" value={formatPercent(stats.overallRoi)} tone={stats.overallRoi >= 0 ? 'profit' : 'loss'} />
        <TickerStat label="Win rate" value={`${(stats.winRate * 100).toFixed(0)}%`} tone="neutral" />
        <TickerStat label="Flips closed" value={String(stats.flipCount)} tone="neutral" />
        <TickerStat label="Tax paid" value={formatCoins(stats.totalTax, { compact: true })} tone="neutral" />
        <TickerStat label="Open inventory" value={formatCoins(stats.openPositionsValue, { compact: true })} tone="neutral" />
      </div>

      {insights.length > 0 && (
        <Card className="p-5">
          <h3 className="font-display text-sm font-medium text-mist-300">Notable insights</h3>
          <ul className="mt-3 space-y-2">
            {insights.map((line, i) => (
              <li key={i} className="flex gap-2 text-sm text-mist-300">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-gold-400" />
                {line}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <Card className="p-5 lg:col-span-3">
          <h3 className="font-display text-sm font-medium text-mist-300">Cumulative profit</h3>
          <div className="mt-3 h-64">
            {profitOverTime.length > 1 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={profitOverTime}>
                  <defs>
                    <linearGradient id="profitFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#e3a73e" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#e3a73e" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#1e2740" vertical={false} />
                  <XAxis dataKey="date" tick={{ fill: '#6b7590', fontSize: 11 }} tickFormatter={(d) => d.slice(5)} axisLine={{ stroke: '#2a3552' }} tickLine={false} />
                  <YAxis tick={{ fill: '#6b7590', fontSize: 11 }} tickFormatter={(v) => formatCoins(v, { compact: true })} axisLine={false} tickLine={false} width={56} />
                  <Tooltip
                    contentStyle={{ background: '#161d2e', border: '1px solid #2a3552', borderRadius: 8, fontSize: 12 }}
                    labelStyle={{ color: '#8a93a6' }}
                    formatter={(v) => [formatCoins(Number(v), { compact: true }), 'Cumulative']}
                  />
                  <Area type="monotone" dataKey="cumulative" stroke="#e3a73e" strokeWidth={2} fill="url(#profitFill)" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-mist-400">Close more flips to see a trend</div>
            )}
          </div>
        </Card>

        <Card className="p-5 lg:col-span-2">
          <h3 className="font-display text-sm font-medium text-mist-300">Top items by profit</h3>
          <div className="mt-3 h-64">
            {topItems.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topItems} layout="vertical" margin={{ left: 8 }}>
                  <XAxis type="number" tick={{ fill: '#6b7590', fontSize: 11 }} tickFormatter={(v) => formatCoins(v, { compact: true })} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="itemName" tick={{ fill: '#8a93a6', fontSize: 11 }} width={110} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ background: '#161d2e', border: '1px solid #2a3552', borderRadius: 8, fontSize: 12 }}
                    formatter={(v) => [formatCoins(Number(v), { compact: true }), 'Profit']}
                    cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                  />
                  <Bar dataKey="totalProfit" radius={[0, 4, 4, 0]}>
                    {topItems.map((it, i) => (
                      <Cell key={i} fill={it.totalProfit >= 0 ? '#4ade80' : '#f87171'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-mist-400">No closed flips yet</div>
            )}
          </div>
        </Card>
      </div>

      <Card className="p-5">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-medium text-mist-300">Item performance</h3>
          <span className="text-xs text-mist-400">{itemBreakdown.length} items flipped</span>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-ink-700 text-left text-xs uppercase tracking-wide text-mist-400">
                <th className="pb-2 pr-4 font-medium">Item</th>
                <th className="pb-2 pr-4 font-medium text-right">Flips</th>
                <th className="pb-2 pr-4 font-medium text-right">Qty</th>
                <th className="pb-2 pr-4 font-medium text-right">Cost</th>
                <th className="pb-2 pr-4 font-medium text-right">Profit</th>
                <th className="pb-2 pr-4 font-medium text-right">ROI</th>
                <th className="pb-2 font-medium text-right">Avg hold</th>
              </tr>
            </thead>
            <tbody className="font-mono-num">
              {itemBreakdown.map((it) => (
                <tr key={it.itemName} className="border-b border-ink-700/50 last:border-0">
                  <td className="py-2 pr-4 font-sans">{it.itemName}</td>
                  <td className="py-2 pr-4 text-right text-mist-300">{it.flipCount}</td>
                  <td className="py-2 pr-4 text-right text-mist-300">{it.quantityFlipped.toLocaleString()}</td>
                  <td className="py-2 pr-4 text-right text-mist-300">{formatCoins(it.totalCost, { compact: true })}</td>
                  <td className={`py-2 pr-4 text-right font-medium ${it.totalProfit >= 0 ? 'text-profit-400' : 'text-loss-400'}`}>
                    {formatCoins(it.totalProfit, { compact: true })}
                  </td>
                  <td className="py-2 text-right">
                    <Badge tone={it.roi >= 0 ? 'profit' : 'loss'}>{formatPercent(it.roi)}</Badge>
                  </td>
                  <td className="py-2 pl-4 text-right text-mist-400">{formatHoldTime(it.avgHoldMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {(stats.bestFlip || stats.worstFlip) && (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {stats.bestFlip && (
            <Card className="p-5">
              <h3 className="font-display text-sm font-medium text-mist-300">Best flip</h3>
              <p className="mt-2 font-display text-lg">{stats.bestFlip.itemName}</p>
              <p className="font-mono-num text-2xl font-semibold text-profit-400">{formatCoins(stats.bestFlip.profit, { compact: true })}</p>
              <p className="mt-1 text-xs text-mist-400">
                {stats.bestFlip.quantity.toLocaleString()}x · bought {formatDateOnly(stats.bestFlip.buyTimestamp)} · sold {formatDateOnly(stats.bestFlip.sellTimestamp)}
              </p>
            </Card>
          )}
          {stats.worstFlip && (
            <Card className="p-5">
              <h3 className="font-display text-sm font-medium text-mist-300">Worst flip</h3>
              <p className="mt-2 font-display text-lg">{stats.worstFlip.itemName}</p>
              <p className={`font-mono-num text-2xl font-semibold ${stats.worstFlip.profit >= 0 ? 'text-profit-400' : 'text-loss-400'}`}>
                {formatCoins(stats.worstFlip.profit, { compact: true })}
              </p>
              <p className="mt-1 text-xs text-mist-400">
                {stats.worstFlip.quantity.toLocaleString()}x · bought {formatDateOnly(stats.worstFlip.buyTimestamp)} · sold {formatDateOnly(stats.worstFlip.sellTimestamp)}
              </p>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

function TickerStat({ label, value, tone }: { label: string; value: string; tone: 'profit' | 'loss' | 'neutral' }) {
  const toneClass = tone === 'profit' ? 'text-profit-400' : tone === 'loss' ? 'text-loss-400' : 'text-mist-100';
  return (
    <div className="flex min-w-[140px] flex-1 flex-col gap-1 rounded-xl border border-ink-700 bg-ink-800/60 px-4 py-3">
      <span className="text-xs uppercase tracking-wide text-mist-400">{label}</span>
      <span className={`font-mono-num text-xl font-semibold ${toneClass}`}>{value}</span>
    </div>
  );
}
