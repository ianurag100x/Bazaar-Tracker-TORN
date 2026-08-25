import { useMemo, useState } from 'react';
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { Plus, Trash2 } from 'lucide-react';
import type { IncomeEntry, Category } from '../lib/db';
import { addIncome, updateIncome, deleteIncome, addCategory, updateCategory, deleteCategory } from '../lib/db';
import { Card, Button, Input, Select, Label, Badge, EmptyState, Pagination } from './ui';
import { formatCoins, formatDate, toDatetimeLocal } from '../lib/format';

const SWATCHES = ['#e3a73e', '#4fa6a0', '#4ade80', '#f87171', '#60a5fa', '#a78bfa', '#f472b6', '#fb923c', '#22d3ee', '#94a3b8'];

export function Income({
  income, categories, onChanged,
}: {
  income: IncomeEntry[];
  categories: Category[];
  onChanged: () => void;
}) {
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const total = income.reduce((s, e) => s + e.amount, 0);
  const startOfMonth = new Date(); startOfMonth.setDate(1); startOfMonth.setHours(0, 0, 0, 0);
  const thisMonth = income.filter((e) => e.timestamp >= startOfMonth.getTime()).reduce((s, e) => s + e.amount, 0);

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of income) {
      const key = e.categoryId ?? 'uncategorized';
      map.set(key, (map.get(key) ?? 0) + e.amount);
    }
    return Array.from(map.entries())
      .map(([id, value]) => ({
        id,
        name: id === 'uncategorized' ? 'Uncategorized' : (categoryById.get(id)?.name ?? 'Deleted category'),
        color: id === 'uncategorized' ? '#6b7590' : (categoryById.get(id)?.color ?? '#6b7590'),
        value,
      }))
      .sort((a, b) => b.value - a.value);
  }, [income, categoryById]);

  const topCategory = byCategory[0];

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-teal-400/20 bg-teal-400/5 px-4 py-3 text-sm text-mist-300">
        Income here is tracked separately from bazaar flipping — giveaways, donations, payouts, and anything else that isn't a trade.
      </div>

      <div className="flex flex-wrap gap-3">
        <TickerStat label="Total additional income" value={formatCoins(total, { compact: true })} />
        <TickerStat label="This month" value={formatCoins(thisMonth, { compact: true })} />
        <TickerStat label="Entries" value={String(income.length)} />
        <TickerStat label="Top category" value={topCategory ? topCategory.name : '—'} />
      </div>

      {income.length > 0 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <Card className="p-5 lg:col-span-2">
            <h3 className="font-display text-sm font-medium text-mist-300">By category</h3>
            <div className="mt-2 h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={byCategory} dataKey="value" nameKey="name" innerRadius={45} outerRadius={75} paddingAngle={2}>
                    {byCategory.map((c) => <Cell key={c.id} fill={c.color} />)}
                  </Pie>
                  <Tooltip
                    contentStyle={{ background: '#161d2e', border: '1px solid #2a3552', borderRadius: 8, fontSize: 12 }}
                    formatter={(v) => formatCoins(Number(v), { compact: true })}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card className="p-5 lg:col-span-3">
            <CategoryManager categories={categories} onChanged={onChanged} />
          </Card>
        </div>
      )}

      {income.length === 0 && (
        <Card className="p-5">
          <CategoryManager categories={categories} onChanged={onChanged} />
        </Card>
      )}

      <AddIncomeForm categories={categories} onAdded={onChanged} />

      <IncomeList income={income} categories={categories} onChanged={onChanged} />
    </div>
  );
}

function TickerStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-[160px] flex-1 flex-col gap-1 rounded-xl border border-ink-700 bg-ink-800/60 px-4 py-3">
      <span className="text-xs uppercase tracking-wide text-mist-400">{label}</span>
      <span className="font-mono-num text-xl font-semibold text-mist-100">{value}</span>
    </div>
  );
}

function CategoryManager({ categories, onChanged }: { categories: Category[]; onChanged: () => void }) {
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(SWATCHES[0]);
  const [adding, setAdding] = useState(false);

  async function createCategory() {
    if (!newName.trim()) return;
    await addCategory({ name: newName.trim(), color: newColor });
    setNewName('');
    setNewColor(SWATCHES[Math.floor(Math.random() * SWATCHES.length)]);
    setAdding(false);
    onChanged();
  }

  async function removeCategory(id?: string) {
    if (!id) return;
    if (!confirm('Delete this category? Entries using it will become Uncategorized.')) return;
    await deleteCategory(id);
    onChanged();
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <h3 className="font-display text-sm font-medium text-mist-300">Categories</h3>
        <button onClick={() => setAdding((v) => !v)} className="flex items-center gap-1 text-xs text-gold-400 hover:underline">
          <Plus className="h-3.5 w-3.5" /> New category
        </button>
      </div>

      {adding && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-ink-700 p-3">
          <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Category name" className="w-40" />
          <div className="flex gap-1">
            {SWATCHES.map((c) => (
              <button
                key={c}
                onClick={() => setNewColor(c)}
                style={{ backgroundColor: c }}
                className={`h-6 w-6 rounded-full ${newColor === c ? 'ring-2 ring-mist-100 ring-offset-2 ring-offset-ink-800' : ''}`}
              />
            ))}
            <input type="color" value={newColor} onChange={(e) => setNewColor(e.target.value)} className="h-6 w-6 cursor-pointer rounded-full border-0 bg-transparent" />
          </div>
          <Button className="px-3 py-1.5 text-xs" onClick={createCategory} disabled={!newName.trim()}>Add</Button>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {categories.map((c) => (
          <CategoryChip key={c.id} category={c} onChanged={onChanged} onDelete={() => removeCategory(c.id)} />
        ))}
        {categories.length === 0 && <p className="text-sm text-mist-400">No categories yet — add one above.</p>}
      </div>
    </div>
  );
}

function CategoryChip({ category, onChanged, onDelete }: { category: Category; onChanged: () => void; onDelete: () => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const [color, setColor] = useState(category.color);

  async function save() {
    if (!category.id) return;
    await updateCategory(category.id, { name: name.trim() || category.name, color });
    setEditing(false);
    onChanged();
  }

  if (editing) {
    return (
      <div className="flex items-center gap-1.5 rounded-full border border-ink-600 bg-ink-900 py-1 pl-1 pr-2">
        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-5 w-5 cursor-pointer rounded-full border-0 bg-transparent" />
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
          className="w-24 bg-transparent text-xs text-mist-100 focus:outline-none"
          autoFocus
        />
        <button onClick={save} className="text-xs text-profit-400">✓</button>
      </div>
    );
  }

  return (
    <div className="group flex items-center gap-1.5 rounded-full border border-ink-600 bg-ink-900 py-1 pl-1 pr-2">
      <button onClick={() => setEditing(true)} className="flex items-center gap-1.5">
        <span className="h-3 w-3 rounded-full" style={{ backgroundColor: category.color }} />
        <span className="text-xs text-mist-200">{category.name}</span>
      </button>
      <button onClick={onDelete} className="text-mist-400 opacity-0 hover:text-loss-400 group-hover:opacity-100">
        <Trash2 className="h-3 w-3" />
      </button>
    </div>
  );
}

function AddIncomeForm({ categories, onAdded }: { categories: Category[]; onAdded: () => void }) {
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [source, setSource] = useState('');
  const [note, setNote] = useState('');
  const [when, setWhen] = useState(toDatetimeLocal(Date.now()));
  const [status, setStatus] = useState<string | null>(null);

  const amountVal = parseFloat(amount);
  const valid = amountVal > 0 && source.trim().length > 0;

  async function handleSubmit() {
    if (!valid) return;
    await addIncome({
      amount: amountVal,
      categoryId: categoryId || undefined,
      source: source.trim(),
      note: note.trim() || undefined,
      timestamp: new Date(when).getTime(),
    });
    setStatus(`Added ${formatCoins(amountVal, { compact: true })} from ${source.trim()}`);
    setAmount('');
    setSource('');
    setNote('');
    onAdded();
    setTimeout(() => setStatus(null), 3000);
  }

  return (
    <Card className="max-w-xl p-6">
      <h2 className="font-display text-lg font-semibold">Add income</h2>
      <p className="mt-1 text-sm text-mist-400">A giveaway prize, a donation from a friend, a payout — anything outside of flipping.</p>

      <div className="mt-5 grid grid-cols-2 gap-4">
        <div>
          <Label>Amount</Label>
          <Input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="50000" />
        </div>
        <div>
          <Label>Category</Label>
          <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">Uncategorized</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>
        <div className="col-span-2">
          <Label>Source</Label>
          <Input value={source} onChange={(e) => setSource(e.target.value)} placeholder="Who or what it came from — e.g. Discord giveaway, John, weekly payout" />
        </div>
        <div className="col-span-2">
          <Label>Date &amp; time</Label>
          <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        </div>
        <div className="col-span-2">
          <Label>Note (optional)</Label>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Any extra detail" />
        </div>
      </div>

      <div className="mt-5 flex items-center gap-3">
        <Button onClick={handleSubmit} disabled={!valid}>Add income</Button>
        {status && <span className="text-sm text-profit-400">{status}</span>}
      </div>
    </Card>
  );
}

function IncomeList({
  income, categories, onChanged,
}: {
  income: IncomeEntry[];
  categories: Category[];
  onChanged: () => void;
}) {
  const [categoryFilter, setCategoryFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [editingId, setEditingId] = useState<string | null>(null);

  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const filtered = useMemo(() => {
    return income.filter((e) => {
      if (categoryFilter && e.categoryId !== categoryFilter) return false;
      if (search && !e.source.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [income, categoryFilter, search]);

  const paged = useMemo(() => filtered.slice((page - 1) * pageSize, page * pageSize), [filtered, page, pageSize]);

  if (income.length === 0) {
    return <EmptyState title="No income logged yet" body="Add your first entry above." />;
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-56">
          <Label>Search source</Label>
          <Input placeholder="Who it came from…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <div className="w-48">
          <Label>Category</Label>
          <Select value={categoryFilter} onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}>
            <option value="">All categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>
      </div>

      <div className="mt-4 space-y-2">
        {paged.map((entry) => (
          <IncomeRow
            key={entry.id}
            entry={entry}
            category={entry.categoryId ? categoryById.get(entry.categoryId) : undefined}
            categories={categories}
            editing={editingId === entry.id}
            onEdit={() => setEditingId(entry.id ?? null)}
            onCancel={() => setEditingId(null)}
            onSave={async (changes) => {
              if (entry.id) await updateIncome(entry.id, changes);
              setEditingId(null);
              onChanged();
            }}
            onDelete={async () => {
              if (entry.id) await deleteIncome(entry.id);
              onChanged();
            }}
          />
        ))}
        {paged.length === 0 && <p className="py-6 text-center text-sm text-mist-400">No entries match these filters.</p>}
      </div>

      <div className="mt-4">
        <Pagination
          page={page}
          pageSize={pageSize}
          totalItems={filtered.length}
          onPageChange={setPage}
          onPageSizeChange={(s) => { setPageSize(s); setPage(1); }}
          itemLabel="entries"
          pageSizeOptions={[10, 25, 50]}
        />
      </div>
    </Card>
  );
}

function IncomeRow({
  entry, category, categories, editing, onEdit, onCancel, onSave, onDelete,
}: {
  entry: IncomeEntry;
  category?: Category;
  categories: Category[];
  editing: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: (changes: Partial<IncomeEntry>) => void;
  onDelete: () => void;
}) {
  const [amount, setAmount] = useState(entry.amount);
  const [source, setSource] = useState(entry.source);
  const [categoryId, setCategoryId] = useState(entry.categoryId ?? '');

  if (editing) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-gold-400/30 bg-ink-700/30 px-3 py-2">
        <input type="number" value={amount} onChange={(e) => setAmount(parseFloat(e.target.value) || 0)} className="w-28 rounded border border-ink-600 bg-ink-900 px-2 py-1 text-sm focus:outline-none" />
        <input value={source} onChange={(e) => setSource(e.target.value)} className="w-40 rounded border border-ink-600 bg-ink-900 px-2 py-1 text-sm focus:outline-none" />
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="rounded border border-ink-600 bg-ink-900 px-2 py-1 text-sm focus:outline-none">
          <option value="">Uncategorized</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <Button variant="primary" className="px-2 py-1 text-xs" onClick={() => onSave({ amount, source: source.trim(), categoryId: categoryId || undefined })}>Save</Button>
        <Button variant="ghost" className="px-2 py-1 text-xs" onClick={onCancel}>Cancel</Button>
      </div>
    );
  }

  return (
    <div className="group flex flex-wrap items-center gap-3 rounded-lg border border-ink-700/70 bg-ink-900/40 px-3 py-2 text-sm">
      {category ? (
        <Badge tone="neutral"><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: category.color }} />{category.name}</Badge>
      ) : (
        <Badge tone="neutral">Uncategorized</Badge>
      )}
      <span className="font-mono-num font-semibold text-profit-400">+{formatCoins(entry.amount, { compact: true })}</span>
      <span className="text-mist-300">{entry.source}</span>
      {entry.note && <span className="text-xs text-mist-400">— {entry.note}</span>}
      <span className="ml-auto text-xs text-mist-400">{formatDate(entry.timestamp)}</span>
      <div className="flex gap-2 opacity-0 group-hover:opacity-100">
        <button onClick={onEdit} className="text-mist-400 hover:text-gold-400">✎</button>
        <button onClick={onDelete} className="text-mist-400 hover:text-loss-400">✕</button>
      </div>
    </div>
  );
}
