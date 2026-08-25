import { useState } from 'react';
import type { Transaction, TxType } from '../lib/db';
import { addTransaction } from '../lib/db';
import { Card, Button, Input, Label, Select } from './ui';
import { toDatetimeLocal } from '../lib/format';

export function ManualEntry({ onAdded, knownItems, knownTraders }: { onAdded: () => void; knownItems: string[]; knownTraders: string[] }) {
  const [itemName, setItemName] = useState('');
  const [type, setType] = useState<TxType>('buy');
  const [quantity, setQuantity] = useState('');
  const [priceMode, setPriceMode] = useState<'unit' | 'total'>('unit');
  const [price, setPrice] = useState('');
  const [when, setWhen] = useState(toDatetimeLocal(Date.now()));
  const [counterparty, setCounterparty] = useState('');
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<string | null>(null);

  const qty = parseFloat(quantity);
  const priceVal = parseFloat(price);
  const unitPrice = priceMode === 'unit' ? priceVal : priceVal / qty;
  const totalPrice = priceMode === 'total' ? priceVal : priceVal * qty;
  const valid = itemName.trim().length > 0 && qty > 0 && priceVal > 0;

  async function handleSubmit() {
    if (!valid) return;
    const tx: Transaction = {
      itemName: itemName.trim(),
      type,
      quantity: qty,
      unitPrice,
      totalPrice,
      timestamp: new Date(when).getTime(),
      source: 'manual',
      counterparty: counterparty.trim() || undefined,
      note: note.trim() || undefined,
    };
    await addTransaction(tx);
    setStatus(`Added: ${type === 'buy' ? 'Bought' : 'Sold'} ${qty}x ${itemName.trim()}`);
    setItemName('');
    setQuantity('');
    setPrice('');
    setCounterparty('');
    setNote('');
    onAdded();
    setTimeout(() => setStatus(null), 3000);
  }

  return (
    <Card className="max-w-xl p-6">
      <h2 className="font-display text-lg font-semibold">Add a transaction</h2>
      <p className="mt-1 text-sm text-mist-400">Log a single purchase or sale with its price, and it'll be matched into your flip history automatically.</p>

      <div className="mt-5 grid grid-cols-2 gap-4">
        <div className="col-span-2">
          <Label>Item name</Label>
          <Input value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder="Enchanted Redstone" list="known-items" />
          <datalist id="known-items">
            {knownItems.map((n) => <option key={n} value={n} />)}
          </datalist>
        </div>

        <div>
          <Label>Type</Label>
          <div className="flex gap-2">
            <button
              onClick={() => setType('buy')}
              className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${type === 'buy' ? 'border-teal-400 bg-teal-400/10 text-teal-400' : 'border-ink-600 text-mist-400 hover:text-mist-100'}`}
            >
              Buy
            </button>
            <button
              onClick={() => setType('sell')}
              className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${type === 'sell' ? 'border-gold-400 bg-gold-400/10 text-gold-400' : 'border-ink-600 text-mist-400 hover:text-mist-100'}`}
            >
              Sell
            </button>
          </div>
        </div>

        <div>
          <Label>Quantity</Label>
          <Input type="number" min="0" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="64" />
        </div>

        <div>
          <Label>Price</Label>
          <Input type="number" min="0" step="0.1" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="1929" />
        </div>

        <div>
          <Label>Price is</Label>
          <Select value={priceMode} onChange={(e) => setPriceMode(e.target.value as 'unit' | 'total')}>
            <option value="unit">Per unit</option>
            <option value="total">Total</option>
          </Select>
        </div>

        <div className="col-span-2">
          <Label>Date &amp; time</Label>
          <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        </div>

        <div className="col-span-2">
          <Label>Trader name (optional)</Label>
          <Input value={counterparty} onChange={(e) => setCounterparty(e.target.value)} placeholder="Who you bought from / sold to" list="known-traders" />
          <datalist id="known-traders">
            {knownTraders.map((n) => <option key={n} value={n} />)}
          </datalist>
        </div>

        <div className="col-span-2">
          <Label>Note (optional)</Label>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. buy order, instant sell..." />
        </div>
      </div>

      {qty > 0 && priceVal > 0 && (
        <p className="mt-3 text-xs text-mist-400">
          = {qty.toLocaleString()}x @ {unitPrice.toLocaleString(undefined, { maximumFractionDigits: 1 })} each · total {totalPrice.toLocaleString(undefined, { maximumFractionDigits: 0 })} coins
        </p>
      )}

      <div className="mt-5 flex items-center gap-3">
        <Button onClick={handleSubmit} disabled={!valid}>Add transaction</Button>
        {status && <span className="text-sm text-profit-400">{status}</span>}
      </div>
    </Card>
  );
}
