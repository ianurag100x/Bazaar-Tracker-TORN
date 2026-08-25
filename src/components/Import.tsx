import { useMemo, useState } from 'react';
import type { Transaction } from '../lib/db';
import { addTransactions } from '../lib/db';
import {
  parseLogText, parseWithMapping, splitDelimited, detectDelimiter, normalizeLogText,
  type ParsedRow, type ColumnMapping,
} from '../lib/parser';
import { Card, Button, Select, Label, Badge } from './ui';
import { formatDate } from '../lib/format';

function txKey(t: { itemName: string; type: string; quantity: number | null; totalPrice: number | null; timestamp: number }): string {
  return `${t.itemName.trim().toLowerCase()}|${t.type}|${t.quantity}|${t.totalPrice}|${t.timestamp}`;
}

export function Import({ onImported, existingTransactions }: { onImported: () => void; existingTransactions: Transaction[] }) {
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'auto' | 'columns'>('auto');
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [mapping, setMapping] = useState<ColumnMapping>({
    itemCol: 0, typeCol: 1, qtyCol: 2, priceCol: 3, priceIsTotal: false, dateCol: null, counterpartyCol: null, hasHeader: true,
  });
  const [committed, setCommitted] = useState<number | null>(null);

  const existingKeys = useMemo(() => new Set(existingTransactions.map(txKey)), [existingTransactions]);

  const duplicateFlags = useMemo(() => {
    const seenInBatch = new Set<string>();
    return rows.map((r) => {
      const key = txKey(r);
      const isDup = existingKeys.has(key) || seenInBatch.has(key);
      seenInBatch.add(key);
      return isDup;
    });
  }, [rows, existingKeys]);

  const delimiter = useMemo(() => detectDelimiter(text), [text]);
  const delimitedRows = useMemo(() => (text.trim() ? splitDelimited(text, delimiter) : []), [text, delimiter]);
  const columnCount = delimitedRows[0]?.length ?? 0;

  function runParse() {
    setCommitted(null);
    if (mode === 'auto') {
      setRows(parseLogText(text));
    } else {
      setRows(parseWithMapping(delimitedRows, mapping));
    }
  }

  function restructureText() {
    setText((prev) => normalizeLogText(prev));
  }

  function updateRow(i: number, changes: Partial<ParsedRow>) {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...changes, valid: true } : r)));
  }

  function removeRow(i: number) {
    setRows((prev) => prev.filter((_, idx) => idx !== i));
  }

  async function commitImport() {
    const toImport = rows.filter((r, i) => {
      if (!(r.valid && r.type && r.quantity && r.unitPrice !== null && r.totalPrice !== null)) return false;
      if (skipDuplicates && duplicateFlags[i]) return false;
      return true;
    });
    const txs: Transaction[] = toImport.map((r) => ({
      itemName: r.itemName,
      type: r.type as 'buy' | 'sell',
      quantity: r.quantity as number,
      unitPrice: r.unitPrice as number,
      totalPrice: r.totalPrice as number,
      timestamp: r.timestamp,
      source: 'import',
      counterparty: r.counterparty,
      note: r.note,
    }));
    await addTransactions(txs);
    setCommitted(txs.length);
    setRows([]);
    setText('');
    onImported();
  }

  const validCount = rows.filter((r) => r.valid).length;
  const duplicateCount = duplicateFlags.filter(Boolean).length;
  const importCount = rows.filter((r, i) => r.valid && !(skipDuplicates && duplicateFlags[i])).length;

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <h2 className="font-display text-lg font-semibold">Import bazaar log</h2>
        <p className="mt-1 text-sm text-mist-400">
          Paste raw log text or CSV/TSV rows below. Trade log lines like{' '}
          <span className="font-mono-num text-mist-300">"You bought 3x Xanax on Mancua's bazaar at $810,999 each for a total of $2,432,997"</span>{' '}
          and item-market sells with fees are recognized automatically, along with a couple of other common phrasings. If your
          format doesn't match, switch to column mode and map the fields yourself.
        </p>

        <div className="mt-4 flex gap-2">
          <button
            onClick={() => setMode('auto')}
            className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${mode === 'auto' ? 'border-gold-400 bg-gold-400/10 text-gold-400' : 'border-ink-600 text-mist-400'}`}
          >
            Auto-detect
          </button>
          <button
            onClick={() => setMode('columns')}
            className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${mode === 'columns' ? 'border-gold-400 bg-gold-400/10 text-gold-400' : 'border-ink-600 text-mist-400'}`}
          >
            CSV / column mapping
          </button>
        </div>

        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={8}
          placeholder={"21:31:29 - 13/07/26 You bought 3x Xanax on Mancua's bazaar at $810,999 each for a total of $2,432,997\n08:49:30 - 15/07/26 You sold 7832x Bottle of Beer on your bazaar to MattchaMcCloud at $989 each for a total of $7,745,848"}
          className="mt-4 w-full rounded-lg border border-ink-600 bg-ink-900 p-3 font-mono-num text-xs text-mist-100 placeholder:text-mist-400 focus:border-gold-400 focus:outline-none"
        />

        {mode === 'columns' && columnCount > 0 && (
          <div className="mt-4 grid grid-cols-2 gap-4 rounded-lg border border-ink-700 p-4 sm:grid-cols-3">
            <ColumnPicker label="Item name column" count={columnCount} value={mapping.itemCol} onChange={(v) => setMapping({ ...mapping, itemCol: v })} />
            <ColumnPicker label="Buy/Sell column" count={columnCount} value={mapping.typeCol} onChange={(v) => setMapping({ ...mapping, typeCol: v })} />
            <ColumnPicker label="Quantity column" count={columnCount} value={mapping.qtyCol} onChange={(v) => setMapping({ ...mapping, qtyCol: v })} />
            <ColumnPicker label="Price column" count={columnCount} value={mapping.priceCol} onChange={(v) => setMapping({ ...mapping, priceCol: v })} />
            <div>
              <Label>Price column is</Label>
              <Select value={mapping.priceIsTotal ? 'total' : 'unit'} onChange={(e) => setMapping({ ...mapping, priceIsTotal: e.target.value === 'total' })}>
                <option value="unit">Per unit</option>
                <option value="total">Total</option>
              </Select>
            </div>
            <div>
              <Label>First row is header?</Label>
              <Select value={mapping.hasHeader ? 'yes' : 'no'} onChange={(e) => setMapping({ ...mapping, hasHeader: e.target.value === 'yes' })}>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </Select>
            </div>
            <div>
              <Label>Counterparty column (optional)</Label>
              <Select
                value={mapping.counterpartyCol === null ? 'none' : mapping.counterpartyCol}
                onChange={(e) => setMapping({ ...mapping, counterpartyCol: e.target.value === 'none' ? null : parseInt(e.target.value, 10) })}
              >
                <option value="none">None</option>
                {Array.from({ length: columnCount }).map((_, i) => (
                  <option key={i} value={i}>Column {i + 1}</option>
                ))}
              </Select>
            </div>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button onClick={runParse} disabled={!text.trim()}>Parse</Button>
          <Button variant="secondary" onClick={restructureText} disabled={!text.trim()}>Fix line breaks</Button>
          {committed !== null && <span className="text-sm text-profit-400">Imported {committed} transactions</span>}
        </div>
        <p className="mt-2 text-xs text-mist-400">
          If your log splits the timestamp onto its own line above each entry, "Fix line breaks" rejoins them into{' '}
          <span className="font-mono-num text-mist-300">[timestamp] entry</span> form so you can double-check it before parsing.
          Parsing also does this automatically, so this is mainly for reviewing messy pastes.
        </p>
      </Card>

      {rows.length > 0 && (
        <Card className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-sm font-medium text-mist-300">
              Preview — {validCount}/{rows.length} rows parsed successfully
              {duplicateCount > 0 && <span className="ml-2 text-loss-400">· {duplicateCount} possible duplicate{duplicateCount !== 1 ? 's' : ''}</span>}
            </h3>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs text-mist-400">
                <input type="checkbox" checked={skipDuplicates} onChange={(e) => setSkipDuplicates(e.target.checked)} className="accent-gold-400" />
                Skip duplicates on import
              </label>
              <Button onClick={commitImport} disabled={importCount === 0}>Import {importCount} rows</Button>
            </div>
          </div>
          <div className="mt-4 max-h-[28rem] overflow-auto">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-ink-800">
                <tr className="border-b border-ink-700 text-left uppercase tracking-wide text-mist-400">
                  <th className="py-2 pr-2 font-medium">#</th>
                  <th className="py-2 pr-2 font-medium">Item</th>
                  <th className="py-2 pr-2 font-medium">Type</th>
                  <th className="py-2 pr-2 font-medium text-right">Qty</th>
                  <th className="py-2 pr-2 font-medium text-right">Unit price</th>
                  <th className="py-2 pr-2 font-medium">Counterparty</th>
                  <th className="py-2 pr-2 font-medium">When</th>
                  <th className="py-2 pr-2 font-medium"></th>
                  <th className="py-2 pr-2 font-medium"></th>
                </tr>
              </thead>
              <tbody className="font-mono-num">
                {rows.map((r, i) => (
                  <tr key={i} className={`border-b border-ink-700/50 ${!r.valid ? 'bg-loss-400/5' : duplicateFlags[i] ? 'opacity-50' : ''}`}>
                    <td className="py-1.5 pr-2 text-mist-400">{r.lineNumber}</td>
                    <td className="py-1.5 pr-2">
                      <input
                        value={r.itemName}
                        onChange={(e) => updateRow(i, { itemName: e.target.value })}
                        className="w-32 bg-transparent font-sans text-mist-100 focus:outline-none focus:border-b focus:border-gold-400"
                      />
                    </td>
                    <td className="py-1.5 pr-2">
                      <select
                        value={r.type}
                        onChange={(e) => updateRow(i, { type: e.target.value as 'buy' | 'sell' })}
                        className="bg-transparent text-mist-100 focus:outline-none"
                      >
                        <option value="">—</option>
                        <option value="buy">buy</option>
                        <option value="sell">sell</option>
                      </select>
                    </td>
                    <td className="py-1.5 pr-2 text-right">
                      <input
                        type="number"
                        value={r.quantity ?? ''}
                        onChange={(e) => updateRow(i, { quantity: parseFloat(e.target.value) || null })}
                        className="w-16 bg-transparent text-right text-mist-100 focus:outline-none"
                      />
                    </td>
                    <td className="py-1.5 pr-2 text-right">
                      <input
                        type="number"
                        value={r.unitPrice ?? ''}
                        onChange={(e) => {
                          const up = parseFloat(e.target.value) || null;
                          updateRow(i, { unitPrice: up, totalPrice: up && r.quantity ? up * r.quantity : r.totalPrice });
                        }}
                        className="w-20 bg-transparent text-right text-mist-100 focus:outline-none"
                      />
                    </td>
                    <td className="py-1.5 pr-2 text-mist-400">{r.counterparty ?? '—'}</td>
                    <td className="py-1.5 pr-2 text-mist-400">{formatDate(r.timestamp)}</td>
                    <td className="py-1.5 pr-2">{duplicateFlags[i] && <Badge tone="loss">Duplicate</Badge>}</td>
                    <td className="py-1.5 pr-2">
                      <button onClick={() => removeRow(i)} className="text-mist-400 hover:text-loss-400">✕</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.some((r) => !r.valid) && (
            <p className="mt-3 text-xs text-loss-400">
              Rows highlighted in red couldn't be fully parsed — edit them inline, fix the item/type/qty/price fields, or remove them before importing.
            </p>
          )}
        </Card>
      )}
    </div>
  );
}

function ColumnPicker({ label, count, value, onChange }: { label: string; count: number; value: number; onChange: (v: number) => void }) {
  return (
    <div>
      <Label>{label}</Label>
      <Select value={value} onChange={(e) => onChange(parseInt(e.target.value, 10))}>
        {Array.from({ length: count }).map((_, i) => (
          <option key={i} value={i}>Column {i + 1}</option>
        ))}
      </Select>
    </div>
  );
}
