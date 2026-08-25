import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import type { Transaction } from '../lib/db';
import { deleteTransaction, updateTransaction } from '../lib/db';
import { computeFlips } from '../lib/stats';
import { Card, Badge, Input, Select, Button, EmptyState, MinSlider, Pagination } from './ui';
import { formatCoins, formatDate } from '../lib/format';

type SortMode = 'recent' | 'alphabetical' | 'most-active' | 'highest-volume';

interface ItemGroup {
  itemName: string;
  transactions: Transaction[];
  buyCount: number;
  sellCount: number;
  boughtQty: number;
  soldQty: number;
  totalValue: number;
  profit: number;
  lastActivity: number;
  minBuyPrice: number | null;
  maxBuyPrice: number | null;
  minSellPrice: number | null;
  maxSellPrice: number | null;
}

export function Transactions({ transactions, taxRate, onChanged }: { transactions: Transaction[]; taxRate: number; onChanged: () => void }) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'buy' | 'sell'>('all');
  const [sort, setSort] = useState<SortMode>('recent');
  const [minValue, setMinValue] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);

  const profitByItem = useMemo(() => {
    const { flips } = computeFlips(transactions, taxRate);
    const map = new Map<string, number>();
    for (const f of flips) map.set(f.itemName, (map.get(f.itemName) ?? 0) + f.profit);
    return map;
  }, [transactions, taxRate]);

  const maxTxValue = useMemo(() => transactions.reduce((m, t) => Math.max(m, t.totalPrice), 0), [transactions]);

  const groups = useMemo(() => {
    const filtered = transactions.filter((t) => {
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (t.totalPrice < minValue) return false;
      if (search) {
        const q = search.toLowerCase();
        if (!t.itemName.toLowerCase().includes(q) && !(t.counterparty ?? '').toLowerCase().includes(q)) return false;
      }
      return true;
    });

    const byItem = new Map<string, Transaction[]>();
    for (const t of filtered) {
      const list = byItem.get(t.itemName) ?? [];
      list.push(t);
      byItem.set(t.itemName, list);
    }

    const result: ItemGroup[] = Array.from(byItem.entries()).map(([itemName, txs]) => {
      const sorted = [...txs].sort((a, b) => b.timestamp - a.timestamp);
      const buys = sorted.filter((t) => t.type === 'buy');
      const sells = sorted.filter((t) => t.type === 'sell');
      const buyPrices = buys.map((t) => t.unitPrice);
      const sellPrices = sells.map((t) => t.unitPrice);
      return {
        itemName,
        transactions: sorted,
        buyCount: buys.length,
        sellCount: sells.length,
        boughtQty: buys.reduce((s, t) => s + t.quantity, 0),
        soldQty: sells.reduce((s, t) => s + t.quantity, 0),
        totalValue: sorted.reduce((s, t) => s + t.totalPrice, 0),
        profit: profitByItem.get(itemName) ?? 0,
        lastActivity: sorted[0]?.timestamp ?? 0,
        minBuyPrice: buyPrices.length ? Math.min(...buyPrices) : null,
        maxBuyPrice: buyPrices.length ? Math.max(...buyPrices) : null,
        minSellPrice: sellPrices.length ? Math.min(...sellPrices) : null,
        maxSellPrice: sellPrices.length ? Math.max(...sellPrices) : null,
      };
    });

    result.sort((a, b) => {
      switch (sort) {
        case 'alphabetical': return a.itemName.localeCompare(b.itemName);
        case 'most-active': return (b.buyCount + b.sellCount) - (a.buyCount + a.sellCount);
        case 'highest-volume': return b.totalValue - a.totalValue;
        default: return b.lastActivity - a.lastActivity;
      }
    });
    return result;
  }, [transactions, typeFilter, minValue, search, sort, profitByItem]);

  const pagedGroups = useMemo(() => {
    const startIdx = (page - 1) * pageSize;
    return groups.slice(startIdx, startIdx + pageSize);
  }, [groups, page, pageSize]);

  function toggle(item: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(item)) next.delete(item); else next.add(item);
      return next;
    });
  }

  const recentTransactions = useMemo(
    () => [...transactions].sort((a, b) => b.timestamp - a.timestamp).slice(0, 3),
    [transactions]
  );

  if (transactions.length === 0) {
    return <EmptyState title="No transactions logged" body="Import a log or add an entry manually to see it here." />;
  }

  return (
    <div className="space-y-4">
      <Card className="p-5">
        <h3 className="font-display text-sm font-medium text-mist-300">Recent activity</h3>
        <div className="mt-3 space-y-2">
          {recentTransactions.map((t) => (
            <div key={t.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-ink-700/70 bg-ink-900/40 px-3 py-2 text-sm">
              <Badge tone={t.type === 'buy' ? 'buy' : 'sell'}>{t.type}</Badge>
              <span className="font-medium">{t.itemName}</span>
              <span className="font-mono-num text-mist-300">{t.quantity.toLocaleString()}x @ {t.unitPrice.toLocaleString(undefined, { maximumFractionDigits: 1 })}</span>
              <span className="font-mono-num text-mist-400">{formatCoins(t.totalPrice, { compact: true })}</span>
              {t.counterparty && (
                <span className="inline-flex items-center gap-1 text-xs text-mist-400">
                  {t.type === 'buy' ? <ArrowDownLeft className="h-3 w-3 text-teal-400" /> : <ArrowUpRight className="h-3 w-3 text-gold-400" />}
                  {t.counterparty}
                </span>
              )}
              <span className="ml-auto text-xs text-mist-400">{formatDate(t.timestamp)}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-mist-400">Search</label>
            <Input placeholder="Item or trader name…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-mist-400">Type</label>
            <Select value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value as 'all' | 'buy' | 'sell'); setPage(1); }}>
              <option value="all">All</option>
              <option value="buy">Buys only</option>
              <option value="sell">Sells only</option>
            </Select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-mist-400">Sort groups by</label>
            <Select value={sort} onChange={(e) => setSort(e.target.value as SortMode)}>
              <option value="recent">Recent activity</option>
              <option value="alphabetical">Alphabetical</option>
              <option value="most-active">Most transactions</option>
              <option value="highest-volume">Highest volume</option>
            </Select>
          </div>
          <div>
            <MinSlider
              label="Min transaction value"
              min={0}
              max={Math.max(1, maxTxValue)}
              value={minValue}
              onChange={(v) => { setMinValue(v); setPage(1); }}
              format={(v) => formatCoins(v, { compact: true })}
            />
          </div>
        </div>
      </Card>

      <Card className="p-5">
        <div className="space-y-3">
          {pagedGroups.map((g) => (
            <ItemGroupCard
              key={g.itemName}
              group={g}
              expanded={expanded.has(g.itemName)}
              onToggle={() => toggle(g.itemName)}
              editingId={editingId}
              onEdit={setEditingId}
              onChanged={onChanged}
            />
          ))}
          {pagedGroups.length === 0 && (
            <p className="py-8 text-center text-sm text-mist-400">No transactions match these filters.</p>
          )}
        </div>
        <div className="mt-4">
          <Pagination
            page={page}
            pageSize={pageSize}
            totalItems={groups.length}
            onPageChange={setPage}
            onPageSizeChange={(s) => { setPageSize(s); setPage(1); }}
            itemLabel="items"
          />
        </div>
      </Card>
    </div>
  );
}

function ItemGroupCard({
  group, expanded, onToggle, editingId, onEdit, onChanged,
}: {
  group: ItemGroup;
  expanded: boolean;
  onToggle: () => void;
  editingId: string | null;
  onEdit: (id: string | null) => void;
  onChanged: () => void;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-ink-700">
      <button
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-4 bg-ink-800/40 px-4 py-3 text-left transition-colors hover:bg-ink-700/40"
      >
        <div className="flex items-center gap-3">
          {expanded ? <ChevronDown className="h-4 w-4 text-mist-400" /> : <ChevronRight className="h-4 w-4 text-mist-400" />}
          <div>
            <span className="font-display font-medium">{group.itemName}</span>
            <div className="mt-0.5 flex gap-3 font-mono-num text-[11px] text-mist-400">
              {group.minBuyPrice !== null && (
                <span>Buy {formatCoins(group.minBuyPrice, { compact: true })}–{formatCoins(group.maxBuyPrice as number, { compact: true })}</span>
              )}
              {group.minSellPrice !== null && (
                <span>Sell {formatCoins(group.minSellPrice, { compact: true })}–{formatCoins(group.maxSellPrice as number, { compact: true })}</span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-4 font-mono-num text-xs">
          {group.buyCount > 0 && <Badge tone="buy">{group.buyCount} buy{group.buyCount !== 1 ? 's' : ''} · {group.boughtQty.toLocaleString()}x</Badge>}
          {group.sellCount > 0 && <Badge tone="sell">{group.sellCount} sell{group.sellCount !== 1 ? 's' : ''} · {group.soldQty.toLocaleString()}x</Badge>}
          {group.profit !== 0 && (
            <span className={group.profit >= 0 ? 'text-profit-400' : 'text-loss-400'}>
              {formatCoins(group.profit, { compact: true })}
            </span>
          )}
          <span className="hidden text-mist-400 sm:inline">{formatCoins(group.totalValue, { compact: true })} total</span>
        </div>
      </button>

      {expanded && (
        <div className="overflow-x-auto border-t border-ink-700 bg-ink-900/40">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-ink-700/70 text-left text-xs uppercase tracking-wide text-mist-400">
                <th className="py-2 pl-4 pr-3 font-medium">Type</th>
                <th className="py-2 pr-3 font-medium text-right">Qty</th>
                <th className="py-2 pr-3 font-medium text-right">Unit price</th>
                <th className="py-2 pr-3 font-medium text-right">Total</th>
                <th className="py-2 pr-3 font-medium">Trader</th>
                <th className="py-2 pr-3 font-medium">Date</th>
                <th className="py-2 pr-4 font-medium"></th>
              </tr>
            </thead>
            <tbody className="font-mono-num">
              {group.transactions.map((t) => (
                <TxRow
                  key={t.id}
                  tx={t}
                  editing={editingId === t.id}
                  onEdit={() => onEdit(t.id ?? null)}
                  onCancel={() => onEdit(null)}
                  onSave={async (changes) => {
                    if (t.id) await updateTransaction(t.id, changes);
                    onEdit(null);
                    onChanged();
                  }}
                  onDelete={async () => {
                    if (t.id) await deleteTransaction(t.id);
                    onChanged();
                  }}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function TxRow({
  tx, editing, onEdit, onCancel, onSave, onDelete,
}: {
  tx: Transaction;
  editing: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: (changes: Partial<Transaction>) => void;
  onDelete: () => void;
}) {
  const [qty, setQty] = useState(tx.quantity);
  const [unitPrice, setUnitPrice] = useState(tx.unitPrice);
  const [counterparty, setCounterparty] = useState(tx.counterparty ?? '');

  if (editing) {
    return (
      <tr className="border-b border-ink-700/50 bg-ink-700/30 last:border-0">
        <td className="py-2 pl-4 pr-3"><Badge tone={tx.type === 'buy' ? 'buy' : 'sell'}>{tx.type}</Badge></td>
        <td className="py-2 pr-3 text-right">
          <input type="number" value={qty} onChange={(e) => setQty(parseFloat(e.target.value) || 0)} className="w-16 bg-transparent text-right focus:outline-none" />
        </td>
        <td className="py-2 pr-3 text-right">
          <input type="number" value={unitPrice} onChange={(e) => setUnitPrice(parseFloat(e.target.value) || 0)} className="w-20 bg-transparent text-right focus:outline-none" />
        </td>
        <td className="py-2 pr-3 text-right text-mist-400">{formatCoins(qty * unitPrice, { compact: true })}</td>
        <td className="py-2 pr-3">
          <input value={counterparty} onChange={(e) => setCounterparty(e.target.value)} className="w-28 bg-transparent font-sans focus:outline-none" placeholder="—" />
        </td>
        <td className="py-2 pr-3 text-mist-400">{formatDate(tx.timestamp)}</td>
        <td className="py-2 pr-4">
          <div className="flex gap-2">
            <Button variant="primary" className="px-2 py-1 text-xs" onClick={() => onSave({ quantity: qty, unitPrice, totalPrice: qty * unitPrice, counterparty: counterparty.trim() || undefined })}>Save</Button>
            <Button variant="ghost" className="px-2 py-1 text-xs" onClick={onCancel}>Cancel</Button>
          </div>
        </td>
      </tr>
    );
  }

  return (
    <tr className="group border-b border-ink-700/50 last:border-0">
      <td className="py-2 pl-4 pr-3"><Badge tone={tx.type === 'buy' ? 'buy' : 'sell'}>{tx.type}</Badge></td>
      <td className="py-2 pr-3 text-right">{tx.quantity.toLocaleString()}</td>
      <td className="py-2 pr-3 text-right">{tx.unitPrice.toLocaleString(undefined, { maximumFractionDigits: 1 })}</td>
      <td className="py-2 pr-3 text-right">{formatCoins(tx.totalPrice, { compact: true })}</td>
      <td className="py-2 pr-3">
        {tx.counterparty ? (
          <span className="inline-flex items-center gap-1.5 font-sans text-mist-300">
            {tx.type === 'buy'
              ? <ArrowDownLeft className="h-3.5 w-3.5 text-teal-400" />
              : <ArrowUpRight className="h-3.5 w-3.5 text-gold-400" />}
            {tx.counterparty}
          </span>
        ) : (
          <span className="text-mist-400/60">—</span>
        )}
      </td>
      <td className="py-2 pr-3 text-mist-400">{formatDate(tx.timestamp)}</td>
      <td className="py-2 pr-4">
        <div className="flex gap-2 opacity-0 group-hover:opacity-100">
          <button onClick={onEdit} className="text-mist-400 hover:text-gold-400">✎</button>
          <button onClick={onDelete} className="text-mist-400 hover:text-loss-400">✕</button>
        </div>
      </td>
    </tr>
  );
}
