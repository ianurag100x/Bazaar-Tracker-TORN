import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse } from 'csv-parse/sync';
import { pool, query, withTransaction } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');

const TRANSACTIONS_CSV = path.join(DATA_DIR, 'transactions.csv');
const SETTINGS_CSV = path.join(DATA_DIR, 'settings.csv');
const INCOME_CSV = path.join(DATA_DIR, 'income.csv');
const CATEGORIES_CSV = path.join(DATA_DIR, 'categories.csv');

function nullable(value) {
  return value === null || value === undefined || value === '' ? null : value;
}

function rowToTransaction(row) {
  return {
    id: row.id,
    itemName: row.item_name,
    type: row.type,
    quantity: Number(row.quantity),
    unitPrice: Number(row.unit_price),
    totalPrice: Number(row.total_price),
    timestamp: Number(row.timestamp),
    source: row.source,
    counterparty: row.counterparty || undefined,
    note: row.note || undefined,
  };
}

function rowToIncome(row) {
  return {
    id: row.id,
    amount: Number(row.amount),
    categoryId: row.category_id || undefined,
    source: row.source,
    note: row.note || undefined,
    timestamp: Number(row.timestamp),
  };
}

function rowToCategory(row) {
  return { id: row.id, name: row.name, color: row.color };
}

export async function getAllTransactions() {
  const { rows } = await query(`
    SELECT id, item_name, type, quantity, unit_price, total_price, timestamp, source, counterparty, note
    FROM transactions
    ORDER BY timestamp ASC, id ASC
  `);
  return rows.map(rowToTransaction);
}

export async function addTransaction(tx) {
  const created = { ...tx, id: randomUUID() };
  await query(`
    INSERT INTO transactions
      (id, item_name, type, quantity, unit_price, total_price, timestamp, source, counterparty, note)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
  `, [
    created.id,
    created.itemName,
    created.type,
    created.quantity,
    created.unitPrice,
    created.totalPrice,
    created.timestamp,
    created.source,
    nullable(created.counterparty),
    nullable(created.note),
  ]);
  return created;
}

export async function addTransactions(txs) {
  if (!txs.length) return [];

  const created = txs.map((tx) => ({ ...tx, id: randomUUID() }));

  await withTransaction(async (client) => {
    for (const tx of created) {
      await client.query(`
        INSERT INTO transactions
          (id, item_name, type, quantity, unit_price, total_price, timestamp, source, counterparty, note)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      `, [
        tx.id,
        tx.itemName,
        tx.type,
        tx.quantity,
        tx.unitPrice,
        tx.totalPrice,
        tx.timestamp,
        tx.source,
        nullable(tx.counterparty),
        nullable(tx.note),
      ]);
    }
  });

  return created;
}

export async function updateTransaction(id, changes) {
  const existing = await query(`
    SELECT id, item_name, type, quantity, unit_price, total_price, timestamp, source, counterparty, note
    FROM transactions
    WHERE id = $1
  `, [id]);

  if (!existing.rowCount) return null;

  const current = rowToTransaction(existing.rows[0]);
  const updated = { ...current, ...changes, id };

  await query(`
    UPDATE transactions
    SET item_name = $2,
        type = $3,
        quantity = $4,
        unit_price = $5,
        total_price = $6,
        timestamp = $7,
        source = $8,
        counterparty = $9,
        note = $10
    WHERE id = $1
  `, [
    id,
    updated.itemName,
    updated.type,
    updated.quantity,
    updated.unitPrice,
    updated.totalPrice,
    updated.timestamp,
    updated.source,
    nullable(updated.counterparty),
    nullable(updated.note),
  ]);

  return updated;
}

export async function deleteTransaction(id) {
  const result = await query('DELETE FROM transactions WHERE id = $1', [id]);
  return result.rowCount > 0;
}

export async function deleteAllTransactions() {
  await query('DELETE FROM transactions');
}

export async function getSettings() {
  const { rows } = await query('SELECT key, value FROM settings');
  const map = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  return { bazaarTaxRate: parseFloat(map.bazaarTaxRate ?? '0') || 0 };
}

export async function saveSettings(settings) {
  const bazaarTaxRate = Number(settings.bazaarTaxRate) || 0;
  await query(`
    INSERT INTO settings (key, value)
    VALUES ('bazaarTaxRate', $1)
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
  `, [String(bazaarTaxRate)]);
  return { bazaarTaxRate };
}

export async function getAllIncome() {
  const { rows } = await query(`
    SELECT id, amount, category_id, source, note, timestamp
    FROM income
    ORDER BY timestamp ASC, id ASC
  `);
  return rows.map(rowToIncome);
}

export async function addIncome(entry) {
  const created = { ...entry, id: randomUUID() };
  await query(`
    INSERT INTO income (id, amount, category_id, source, note, timestamp)
    VALUES ($1, $2, $3, $4, $5, $6)
  `, [
    created.id,
    created.amount,
    nullable(created.categoryId),
    created.source,
    nullable(created.note),
    created.timestamp,
  ]);
  return created;
}

export async function updateIncome(id, changes) {
  const existing = await query(`
    SELECT id, amount, category_id, source, note, timestamp
    FROM income
    WHERE id = $1
  `, [id]);

  if (!existing.rowCount) return null;

  const current = rowToIncome(existing.rows[0]);
  const updated = { ...current, ...changes, id };

  await query(`
    UPDATE income
    SET amount = $2,
        category_id = $3,
        source = $4,
        note = $5,
        timestamp = $6
    WHERE id = $1
  `, [
    id,
    updated.amount,
    nullable(updated.categoryId),
    updated.source,
    nullable(updated.note),
    updated.timestamp,
  ]);

  return updated;
}

export async function deleteIncome(id) {
  const result = await query('DELETE FROM income WHERE id = $1', [id]);
  return result.rowCount > 0;
}

export async function deleteAllIncome() {
  await query('DELETE FROM income');
}

export async function getCategories() {
  const { rows } = await query(`
    SELECT id, name, color
    FROM categories
    ORDER BY name ASC, id ASC
  `);
  return rows.map(rowToCategory);
}

export async function addCategory(category) {
  const created = { ...category, id: randomUUID() };
  await query(`
    INSERT INTO categories (id, name, color)
    VALUES ($1, $2, $3)
  `, [created.id, created.name, created.color]);
  return created;
}

export async function upsertCategory(category) {
  const created = { id: category.id ?? randomUUID(), name: category.name, color: category.color };
  await query(`
    INSERT INTO categories (id, name, color)
    VALUES ($1, $2, $3)
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      color = EXCLUDED.color
  `, [created.id, created.name, created.color]);
  return created;
}

export async function updateCategory(id, changes) {
  const existing = await query('SELECT id, name, color FROM categories WHERE id = $1', [id]);
  if (!existing.rowCount) return null;

  const updated = { ...rowToCategory(existing.rows[0]), ...changes, id };
  await query(`
    UPDATE categories
    SET name = $2, color = $3
    WHERE id = $1
  `, [id, updated.name, updated.color]);

  return updated;
}

export async function deleteCategory(id) {
  const result = await query('DELETE FROM categories WHERE id = $1', [id]);
  return result.rowCount > 0;
}

function csvRows(file) {
  return parse(file, { columns: true, skip_empty_lines: true });
}

function escapeCsv(value) {
  const string = value === null || value === undefined ? '' : String(value);
  return `"${string.replaceAll('"', '""')}"`;
}

function toCsv(headers, rows) {
  return [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n') + '\n';
}

export async function exportTransactionsCsv() {
  const transactions = await getAllTransactions();
  return toCsv(
    ['id', 'itemName', 'type', 'quantity', 'unitPrice', 'totalPrice', 'timestamp', 'source', 'counterparty', 'note'],
    transactions.map((tx) => [tx.id, tx.itemName, tx.type, tx.quantity, tx.unitPrice, tx.totalPrice, tx.timestamp, tx.source, tx.counterparty ?? '', tx.note ?? '']),
  );
}

export async function exportSettingsCsv() {
  const settings = await getSettings();
  return toCsv(['key', 'value'], [['bazaarTaxRate', settings.bazaarTaxRate]]);
}

export async function exportIncomeCsv() {
  const income = await getAllIncome();
  return toCsv(
    ['id', 'amount', 'categoryId', 'source', 'note', 'timestamp'],
    income.map((entry) => [entry.id, entry.amount, entry.categoryId ?? '', entry.source, entry.note ?? '', entry.timestamp]),
  );
}

export async function exportCategoriesCsv() {
  const categories = await getCategories();
  return toCsv(
    ['id', 'name', 'color'],
    categories.map((category) => [category.id, category.name, category.color]),
  );
}

export async function initializeDatabase() {
  const schema = await fs.readFile(path.join(__dirname, 'schema.sql'), 'utf8');
  await pool.query(schema);
}

export async function migrateCsvData() {
  const [transactionsFile, incomeFile, categoriesFile, settingsFile] = await Promise.all([
    fs.readFile(TRANSACTIONS_CSV, 'utf8'),
    fs.readFile(INCOME_CSV, 'utf8'),
    fs.readFile(CATEGORIES_CSV, 'utf8'),
    fs.readFile(SETTINGS_CSV, 'utf8'),
  ]);

  const transactions = csvRows(transactionsFile);
  const income = csvRows(incomeFile);
  const categories = csvRows(categoriesFile);
  const settings = csvRows(settingsFile);

  await initializeDatabase();

  await withTransaction(async (client) => {
    for (const row of categories) {
      await client.query(`
        INSERT INTO categories (id, name, color)
        VALUES ($1, $2, $3)
        ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, color = EXCLUDED.color
      `, [row.id, row.name, row.color]);
    }

    for (const row of transactions) {
      await client.query(`
        INSERT INTO transactions
          (id, item_name, type, quantity, unit_price, total_price, timestamp, source, counterparty, note)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        ON CONFLICT (id) DO UPDATE SET
          item_name = EXCLUDED.item_name,
          type = EXCLUDED.type,
          quantity = EXCLUDED.quantity,
          unit_price = EXCLUDED.unit_price,
          total_price = EXCLUDED.total_price,
          timestamp = EXCLUDED.timestamp,
          source = EXCLUDED.source,
          counterparty = EXCLUDED.counterparty,
          note = EXCLUDED.note
      `, [
        row.id,
        row.itemName,
        row.type,
        Number(row.quantity),
        Number(row.unitPrice),
        Number(row.totalPrice),
        Number(row.timestamp),
        row.source,
        nullable(row.counterparty),
        nullable(row.note),
      ]);
    }

    for (const row of income) {
      await client.query(`
        INSERT INTO income (id, amount, category_id, source, note, timestamp)
        VALUES ($1, $2, $3, $4, $5, $6)
        ON CONFLICT (id) DO UPDATE SET
          amount = EXCLUDED.amount,
          category_id = EXCLUDED.category_id,
          source = EXCLUDED.source,
          note = EXCLUDED.note,
          timestamp = EXCLUDED.timestamp
      `, [
        row.id,
        Number(row.amount),
        nullable(row.categoryId),
        row.source,
        nullable(row.note),
        Number(row.timestamp),
      ]);
    }

    for (const row of settings) {
      await client.query(`
        INSERT INTO settings (key, value)
        VALUES ($1, $2)
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
      `, [row.key, row.value]);
    }
  });

  return {
    categories: categories.length,
    transactions: transactions.length,
    income: income.length,
    settings: settings.length,
  };
}
