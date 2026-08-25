import { useEffect, useState, useCallback } from 'react';
import { LayoutDashboard, FileInput, PlusCircle, Receipt, Boxes, SettingsIcon, Coins, Gift } from 'lucide-react';
import { getAllTransactions, getSettings, getAllIncome, getCategories, type Transaction, type AppSettings, type IncomeEntry, type Category } from './lib/db';
import { Dashboard } from './components/Dashboard';
import { Import } from './components/Import';
import { ManualEntry } from './components/ManualEntry';
import { Transactions } from './components/Transactions';
import { Inventory } from './components/Inventory';
import { Income } from './components/Income';
import { Settings } from './components/Settings';

type Tab = 'dashboard' | 'import' | 'manual' | 'transactions' | 'inventory' | 'income' | 'settings';

const NAV: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'import', label: 'Import log', icon: FileInput },
  { id: 'manual', label: 'Add manually', icon: PlusCircle },
  { id: 'transactions', label: 'Transactions', icon: Receipt },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'income', label: 'Additional Income', icon: Gift },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

export default function App() {
  const [tab, setTab] = useState<Tab>('dashboard');
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [income, setIncome] = useState<IncomeEntry[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [txs, s, inc, cats] = await Promise.all([getAllTransactions(), getSettings(), getAllIncome(), getCategories()]);
      setTransactions(txs);
      setSettings(s);
      setIncome(inc);
      setCategories(cats);
      setError(null);
    } catch {
      setError('Could not reach the local server. Make sure it is running with "npm run dev" (or "npm start") from the project root.');
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  if (!loaded) {
    return (
      <div className="flex min-h-screen items-center justify-center text-mist-400">
        Loading your ledger…
      </div>
    );
  }

  if (error || !settings) {
    return (
      <div className="flex min-h-screen items-center justify-center px-6">
        <div className="max-w-md rounded-xl border border-loss-400/30 bg-ink-800/60 p-6 text-center">
          <p className="font-display text-lg text-loss-400">Can't connect to the server</p>
          <p className="mt-2 text-sm text-mist-400">{error}</p>
          <button onClick={reload} className="mt-4 rounded-lg bg-gold-400 px-4 py-2 text-sm font-semibold text-ink-950 hover:bg-gold-300">
            Retry
          </button>
        </div>
      </div>
    );
  }

  const knownItems = Array.from(new Set(transactions.map((t) => t.itemName))).sort();
  const knownTraders = Array.from(new Set(transactions.map((t) => t.counterparty).filter((c): c is string => !!c))).sort();

  return (
    <div className="flex min-h-screen">
      <aside className="flex w-60 shrink-0 flex-col border-r border-ink-700 bg-ink-900/80 px-4 py-6">
        <div className="mb-8 flex items-center gap-2 px-2">
          <Coins className="h-6 w-6 text-gold-400" />
          <span className="font-display text-lg font-semibold tracking-tight">Bazaar Flip</span>
        </div>
        <nav className="flex flex-1 flex-col gap-1">
          {NAV.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                tab === id ? 'bg-gold-400/10 text-gold-400 border border-gold-400/20' : 'text-mist-400 hover:bg-ink-700 hover:text-mist-100 border border-transparent'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </nav>
        <div className="px-2 text-xs text-mist-400">
          <p>{transactions.length.toLocaleString()} transactions logged</p>
          <p className="mt-1 text-mist-400/70">Saved to CSV files on disk</p>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto px-8 py-8">
        <div className="mx-auto max-w-6xl">
          <Header tab={tab} />
          <div className="mt-6">
            {tab === 'dashboard' && <Dashboard transactions={transactions} taxRate={settings.bazaarTaxRate} />}
            {tab === 'import' && <Import onImported={reload} existingTransactions={transactions} />}
            {tab === 'manual' && <ManualEntry onAdded={reload} knownItems={knownItems} knownTraders={knownTraders} />}
            {tab === 'transactions' && <Transactions transactions={transactions} taxRate={settings.bazaarTaxRate} onChanged={reload} />}
            {tab === 'inventory' && <Inventory transactions={transactions} taxRate={settings.bazaarTaxRate} />}
            {tab === 'income' && <Income income={income} categories={categories} onChanged={reload} />}
            {tab === 'settings' && <Settings settings={settings} transactions={transactions} taxRate={settings.bazaarTaxRate} onChanged={reload} />}
          </div>
        </div>
      </main>
    </div>
  );
}

const TITLES: Record<Tab, { title: string; sub: string }> = {
  dashboard: { title: 'Dashboard', sub: 'How the flipping business is actually doing' },
  import: { title: 'Import log', sub: 'Bring in bazaar transaction logs in bulk' },
  manual: { title: 'Add manually', sub: 'Log a single buy or sell by hand' },
  transactions: { title: 'Transactions', sub: 'Every buy and sell on record' },
  inventory: { title: 'Inventory', sub: 'Unsold stock and unmatched sells' },
  income: { title: 'Additional Income', sub: 'Giveaways, donations, payouts — separate from bazaar flipping' },
  settings: { title: 'Settings', sub: 'Tax rate, backups, and data management' },
};

function Header({ tab }: { tab: Tab }) {
  const { title, sub } = TITLES[tab];
  return (
    <div>
      <h1 className="font-display text-2xl font-semibold text-mist-100">{title}</h1>
      <p className="mt-1 text-sm text-mist-400">{sub}</p>
    </div>
  );
}
