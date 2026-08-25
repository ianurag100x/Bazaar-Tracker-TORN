import { promises as fs } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse } from 'csv-parse/sync';
import { stringify } from 'csv-stringify/sync';
import { randomUUID } from 'crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const TRANSACTIONS_CSV = path.join(DATA_DIR, 'transactions.csv');
const SETTINGS_CSV = path.join(DATA_DIR, 'settings.csv');
const INCOME_CSV = path.join(DATA_DIR, 'income.csv');
const CATEGORIES_CSV = path.join(DATA_DIR, 'categories.csv');

const TRANSACTION_COLUMNS = [
  'id', 'itemName', 'type', 'quantity', 'unitPrice', 'totalPrice', 'timestamp', 'source', 'counterparty', 'note',
];
const INCOME_COLUMNS = ['id', 'amount', 'categoryId', 'source', 'note', 'timestamp'];
const CATEGORY_COLUMNS = ['id', 'name', 'color'];

const DEFAULT_CATEGORIES = [
  { name: 'Giveaway', color: '#e3a73e' },
  { name: 'Donation', color: '#4fa6a0' },
  { name: 'Payout', color: '#4ade80' },
  { name: 'Other', color: '#8a93a6' },
];

/** Tiny mutex so concurrent requests never interleave writes to the same file. */
class Mutex {
  #queue = Promise.resolve();
  run(fn) {
    const result = this.#queue.then(fn, fn);
    this.#queue = result.then(() => {}, () => {});
    return result;
  }
}
const txMutex = new Mutex();
const settingsMutex = new Mutex();
const incomeMutex = new Mutex();
const categoriesMutex = new Mutex();

async function ensureDataFiles() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(TRANSACTIONS_CSV);
  } catch {
    await fs.writeFile(TRANSACTIONS_CSV, stringify([TRANSACTION_COLUMNS]));
  }
  try {
    await fs.access(SETTINGS_CSV);
  } catch {
    await fs.writeFile(SETTINGS_CSV, stringify([['key', 'value'], ['bazaarTaxRate', '0']]));
  }
  try {
    await fs.access(INCOME_CSV);
  } catch {
    await fs.writeFile(INCOME_CSV, stringify([INCOME_COLUMNS]));
  }
  try {
    await fs.access(CATEGORIES_CSV);
  } catch {
    const seeded = DEFAULT_CATEGORIES.map((c) => ({ id: randomUUID(), name: c.name, color: c.color }));
    await fs.writeFile(CATEGORIES_CSV, stringify(seeded.map((c) => [c.id, c.name, c.color]), { header: true, columns: CATEGORY_COLUMNS }));
  }
}

function rowToTransaction(row) {
  return {
    id: row.id,
    itemName: row.itemName,
    type: row.type,
    quantity: Number(row.quantity),
    unitPrice: Number(row.unitPrice),
    totalPrice: Number(row.totalPrice),
    timestamp: Number(row.timestamp),
    source: row.source,
    counterparty: row.counterparty || undefined,
    note: row.note || undefined,
  };
}

function transactionToRow(tx) {
  return {
    id: tx.id,
    itemName: tx.itemName,
    type: tx.type,
    quantity: tx.quantity,
    unitPrice: tx.unitPrice,
    totalPrice: tx.totalPrice,
    timestamp: tx.timestamp,
    source: tx.source,
    counterparty: tx.counterparty ?? '',
    note: tx.note ?? '',
  };
}

async function readTransactionsRaw() {
  await ensureDataFiles();
  const content = await fs.readFile(TRANSACTIONS_CSV, 'utf-8');
  const rows = parse(content, { columns: true, skip_empty_lines: true });
  return rows.map(rowToTransaction);
}

async function writeTransactionsRaw(transactions) {
  const csv = stringify(transactions.map(transactionToRow), { header: true, columns: TRANSACTION_COLUMNS });
  await fs.writeFile(TRANSACTIONS_CSV, csv);
}

export async function getAllTransactions() {
  return txMutex.run(() => readTransactionsRaw());
}

export async function addTransaction(tx) {
  return txMutex.run(async () => {
    const all = await readTransactionsRaw();
    const created = { ...tx, id: randomUUID() };
    all.push(created);
    await writeTransactionsRaw(all);
    return created;
  });
}

export async function addTransactions(txs) {
  return txMutex.run(async () => {
    const all = await readTransactionsRaw();
    const created = txs.map((tx) => ({ ...tx, id: randomUUID() }));
    all.push(...created);
    await writeTransactionsRaw(all);
    return created;
  });
}

export async function updateTransaction(id, changes) {
  return txMutex.run(async () => {
    const all = await readTransactionsRaw();
    const idx = all.findIndex((t) => t.id === id);
    if (idx === -1) return null;
    all[idx] = { ...all[idx], ...changes, id };
    await writeTransactionsRaw(all);
    return all[idx];
  });
}

export async function deleteTransaction(id) {
  return txMutex.run(async () => {
    const all = await readTransactionsRaw();
    const filtered = all.filter((t) => t.id !== id);
    await writeTransactionsRaw(filtered);
    return filtered.length !== all.length;
  });
}

export async function deleteAllTransactions() {
  return txMutex.run(() => writeTransactionsRaw([]));
}

export async function getSettings() {
  return settingsMutex.run(async () => {
    await ensureDataFiles();
    const content = await fs.readFile(SETTINGS_CSV, 'utf-8');
    const rows = parse(content, { columns: true, skip_empty_lines: true });
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return { bazaarTaxRate: parseFloat(map.bazaarTaxRate ?? '0') || 0 };
  });
}

export async function saveSettings(settings) {
  return settingsMutex.run(async () => {
    const rows = [['key', 'value'], ['bazaarTaxRate', String(settings.bazaarTaxRate)]];
    await fs.writeFile(SETTINGS_CSV, stringify(rows));
    return settings;
  });
}

export const paths = { TRANSACTIONS_CSV, SETTINGS_CSV, INCOME_CSV, CATEGORIES_CSV };

// --- Additional income (giveaways, donations, payouts — unrelated to bazaar trading) ---

function rowToIncome(row) {
  return {
    id: row.id,
    amount: Number(row.amount),
    categoryId: row.categoryId || undefined,
    source: row.source,
    note: row.note || undefined,
    timestamp: Number(row.timestamp),
  };
}

function incomeToRow(entry) {
  return {
    id: entry.id,
    amount: entry.amount,
    categoryId: entry.categoryId ?? '',
    source: entry.source,
    note: entry.note ?? '',
    timestamp: entry.timestamp,
  };
}

async function readIncomeRaw() {
  await ensureDataFiles();
  const content = await fs.readFile(INCOME_CSV, 'utf-8');
  const rows = parse(content, { columns: true, skip_empty_lines: true });
  return rows.map(rowToIncome);
}

async function writeIncomeRaw(entries) {
  const csv = stringify(entries.map(incomeToRow), { header: true, columns: INCOME_COLUMNS });
  await fs.writeFile(INCOME_CSV, csv);
}

export async function getAllIncome() {
  return incomeMutex.run(() => readIncomeRaw());
}

export async function addIncome(entry) {
  return incomeMutex.run(async () => {
    const all = await readIncomeRaw();
    const created = { ...entry, id: randomUUID() };
    all.push(created);
    await writeIncomeRaw(all);
    return created;
  });
}

export async function updateIncome(id, changes) {
  return incomeMutex.run(async () => {
    const all = await readIncomeRaw();
    const idx = all.findIndex((e) => e.id === id);
    if (idx === -1) return null;
    all[idx] = { ...all[idx], ...changes, id };
    await writeIncomeRaw(all);
    return all[idx];
  });
}

export async function deleteIncome(id) {
  return incomeMutex.run(async () => {
    const all = await readIncomeRaw();
    const filtered = all.filter((e) => e.id !== id);
    await writeIncomeRaw(filtered);
    return filtered.length !== all.length;
  });
}

export async function deleteAllIncome() {
  return incomeMutex.run(() => writeIncomeRaw([]));
}

async function unassignCategoryFromIncome(categoryId) {
  const all = await readIncomeRaw();
  const changed = all.map((e) => (e.categoryId === categoryId ? { ...e, categoryId: undefined } : e));
  await writeIncomeRaw(changed);
}

// --- Income categories (user-defined, with a color each) ---

async function readCategoriesRaw() {
  await ensureDataFiles();
  const content = await fs.readFile(CATEGORIES_CSV, 'utf-8');
  const rows = parse(content, { columns: true, skip_empty_lines: true });
  return rows.map((r) => ({ id: r.id, name: r.name, color: r.color }));
}

async function writeCategoriesRaw(categories) {
  const csv = stringify(categories, { header: true, columns: CATEGORY_COLUMNS });
  await fs.writeFile(CATEGORIES_CSV, csv);
}

export async function getCategories() {
  return categoriesMutex.run(() => readCategoriesRaw());
}

export async function addCategory(category) {
  return categoriesMutex.run(async () => {
    const all = await readCategoriesRaw();
    const created = { ...category, id: randomUUID() };
    all.push(created);
    await writeCategoriesRaw(all);
    return created;
  });
}

export async function updateCategory(id, changes) {
  return categoriesMutex.run(async () => {
    const all = await readCategoriesRaw();
    const idx = all.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    all[idx] = { ...all[idx], ...changes, id };
    await writeCategoriesRaw(all);
    return all[idx];
  });
}

export async function deleteCategory(id) {
  return categoriesMutex.run(async () => {
    const all = await readCategoriesRaw();
    const filtered = all.filter((c) => c.id !== id);
    if (filtered.length === all.length) return false;
    await writeCategoriesRaw(filtered);
    await incomeMutex.run(() => unassignCategoryFromIncome(id));
    return true;
  });
}
