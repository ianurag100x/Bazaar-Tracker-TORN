import { useRef, useState } from 'react';
import type { AppSettings, Transaction } from '../lib/db';
import { saveSettings, exportAllData, importAllData, deleteAllTransactions, csvDownloadUrls } from '../lib/db';
import { computeFlips } from '../lib/stats';
import { Card, Button, Input, Label } from './ui';

export function Settings({
  settings, transactions, taxRate, onChanged,
}: {
  settings: AppSettings;
  transactions: Transaction[];
  taxRate: number;
  onChanged: () => void;
}) {
  const [taxPct, setTaxPct] = useState((settings.bazaarTaxRate * 100).toString());
  const [status, setStatus] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function saveTax() {
    const rate = parseFloat(taxPct) / 100;
    if (Number.isNaN(rate) || rate < 0) return;
    await saveSettings({ ...settings, bazaarTaxRate: rate });
    setStatus('Tax rate saved');
    onChanged();
    setTimeout(() => setStatus(null), 2500);
  }

  async function handleExport() {
    const json = await exportAllData();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bazaar-flip-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportFlips() {
    const { flips } = computeFlips(transactions, taxRate);
    const header = ['item', 'quantity', 'buyUnitPrice', 'sellUnitPrice', 'cost', 'grossProceeds', 'tax', 'netProceeds', 'profit', 'roi', 'buyDate', 'sellDate', 'holdHours'];
    const rows = flips.map((f) => [
      f.itemName, f.quantity, f.buyUnitPrice.toFixed(2), f.sellUnitPrice.toFixed(2), f.cost.toFixed(2),
      f.grossProceeds.toFixed(2), f.tax.toFixed(2), f.netProceeds.toFixed(2), f.profit.toFixed(2),
      (f.roi * 100).toFixed(2), new Date(f.buyTimestamp).toISOString(), new Date(f.sellTimestamp).toISOString(),
      (f.holdMs / 3_600_000).toFixed(1),
    ]);
    const csv = [header, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bazaar-flips-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportFile(file: File) {
    const text = await file.text();
    const mode = confirm('Merge with existing data? OK = merge, Cancel = replace everything.') ? 'merge' : 'replace';
    const count = await importAllData(text, mode);
    setStatus(`Imported ${count} transactions (${mode})`);
    onChanged();
    setTimeout(() => setStatus(null), 3000);
  }

  async function handleClearAll() {
    if (!confirm('Delete ALL transactions permanently? This cannot be undone. Consider exporting a backup first.')) return;
    await deleteAllTransactions();
    setStatus('All transactions deleted');
    onChanged();
  }

  return (
    <div className="max-w-xl space-y-6">
      <Card className="p-6">
        <h2 className="font-display text-lg font-semibold">Sell tax / fees</h2>
        <p className="mt-1 text-sm text-mist-400">
          An extra percentage subtracted from every matched flip's profit, for games that tax marketplace sales.
          Leave this at 0% if your logs already state the fee-adjusted total (e.g. item market sales that show
          "after $X in fees" get parsed using that net total already) — setting a rate here on top of that would
          double-count it. Use this field for a flat tax your logs don't already reflect.
        </p>
        <div className="mt-4 flex items-end gap-3">
          <div className="w-32">
            <Label>Tax rate (%)</Label>
            <Input type="number" min="0" step="0.01" value={taxPct} onChange={(e) => setTaxPct(e.target.value)} />
          </div>
          <Button onClick={saveTax}>Save</Button>
        </div>
      </Card>

      <Card className="p-6">
        <h2 className="font-display text-lg font-semibold">Data &amp; backups</h2>
        <p className="mt-1 text-sm text-mist-400">
          Your data lives in real CSV files on disk, managed by the local server (<code className="text-mist-300">server/data/transactions.csv</code> and{' '}
          <code className="text-mist-300">server/data/settings.csv</code>), so it survives restarts of both the app and your browser.
          You can open those files directly in any spreadsheet tool, or use the buttons below.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button variant="secondary" onClick={handleExport}>Export JSON backup</Button>
          <Button variant="secondary" onClick={() => fileRef.current?.click()}>Import backup</Button>
          <input ref={fileRef} type="file" accept="application/json" className="hidden" onChange={(e) => e.target.files?.[0] && handleImportFile(e.target.files[0])} />
        </div>
        <div className="mt-3 flex flex-wrap gap-3">
          <a href={csvDownloadUrls.transactions} className="text-sm text-teal-400 hover:underline">Download transactions.csv</a>
          <a href={csvDownloadUrls.settings} className="text-sm text-teal-400 hover:underline">Download settings.csv</a>
          <a href={csvDownloadUrls.income} className="text-sm text-teal-400 hover:underline">Download income.csv</a>
          <a href={csvDownloadUrls.categories} className="text-sm text-teal-400 hover:underline">Download categories.csv</a>
        </div>
        <div className="mt-3">
          <Button variant="secondary" onClick={handleExportFlips}>Export computed flips as CSV</Button>
          <p className="mt-1.5 text-xs text-mist-400">Every closed flip with buy/sell price, profit, ROI, and hold time — ready for a spreadsheet.</p>
        </div>
      </Card>

      <Card className="border-loss-400/30 p-6">
        <h2 className="font-display text-lg font-semibold text-loss-400">Danger zone</h2>
        <p className="mt-1 text-sm text-mist-400">Permanently delete every transaction. This cannot be undone.</p>
        <div className="mt-4">
          <Button variant="danger" onClick={handleClearAll}>Delete all transactions</Button>
        </div>
      </Card>

      {status && <p className="text-sm text-profit-400">{status}</p>}
    </div>
  );
}
