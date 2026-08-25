import { useMemo } from 'react';
import type { Transaction } from '../lib/db';
import { computeFlips } from '../lib/stats';
import { formatCoins, formatDate } from '../lib/format';
import { Card, EmptyState, Badge } from './ui';

export function Inventory({ transactions, taxRate }: { transactions: Transaction[]; taxRate: number }) {
  const { openPositions, unmatchedSells } = useMemo(() => computeFlips(transactions, taxRate), [transactions, taxRate]);

  if (transactions.length === 0) {
    return <EmptyState title="Nothing to show yet" body="Once you log buys and sells, unsold stock and any unmatched sells will appear here." />;
  }

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-medium text-mist-300">Open positions</h3>
          <span className="text-xs text-mist-400">Stock you've bought but haven't sold yet</span>
        </div>
        {openPositions.length === 0 ? (
          <p className="mt-4 text-sm text-mist-400">No open positions — everything you've bought has been sold.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-ink-700 text-left text-xs uppercase tracking-wide text-mist-400">
                  <th className="py-2 pr-4 font-medium">Item</th>
                  <th className="py-2 pr-4 font-medium text-right">Qty held</th>
                  <th className="py-2 pr-4 font-medium text-right">Avg buy price</th>
                  <th className="py-2 pr-4 font-medium text-right">Cost basis</th>
                  <th className="py-2 font-medium">Oldest lot</th>
                </tr>
              </thead>
              <tbody className="font-mono-num">
                {openPositions.sort((a, b) => b.cost - a.cost).map((p) => (
                  <tr key={p.itemName} className="border-b border-ink-700/50 last:border-0">
                    <td className="py-2 pr-4 font-sans">{p.itemName}</td>
                    <td className="py-2 pr-4 text-right">{p.quantity.toLocaleString()}</td>
                    <td className="py-2 pr-4 text-right">{p.avgBuyPrice.toLocaleString(undefined, { maximumFractionDigits: 1 })}</td>
                    <td className="py-2 pr-4 text-right text-gold-400">{formatCoins(p.cost, { compact: true })}</td>
                    <td className="py-2 text-mist-400">{formatDate(p.oldestBuyTimestamp)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="p-6">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-medium text-mist-300">Unmatched sells</h3>
          <span className="text-xs text-mist-400">Sales with no corresponding buy on record</span>
        </div>
        {unmatchedSells.length === 0 ? (
          <p className="mt-4 text-sm text-mist-400">None — every sale matches a logged purchase.</p>
        ) : (
          <>
            <p className="mt-2 text-xs text-mist-400">
              These are excluded from profit stats since there's no buy price to compare against. Log the missing purchase, or ignore if it was starting stock.
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-ink-700 text-left text-xs uppercase tracking-wide text-mist-400">
                    <th className="py-2 pr-4 font-medium">Item</th>
                    <th className="py-2 pr-4 font-medium text-right">Qty</th>
                    <th className="py-2 pr-4 font-medium text-right">Sell price</th>
                    <th className="py-2 font-medium">Date</th>
                  </tr>
                </thead>
                <tbody className="font-mono-num">
                  {unmatchedSells.map((u, i) => (
                    <tr key={i} className="border-b border-ink-700/50 last:border-0">
                      <td className="py-2 pr-4 font-sans">{u.itemName}</td>
                      <td className="py-2 pr-4 text-right"><Badge tone="loss">{u.quantity.toLocaleString()}</Badge></td>
                      <td className="py-2 pr-4 text-right">{u.sellUnitPrice.toLocaleString(undefined, { maximumFractionDigits: 1 })}</td>
                      <td className="py-2 text-mist-400">{formatDate(u.timestamp)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
