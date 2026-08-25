import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import * as store from './csvStore.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '5mb' }));

const api = express.Router();

api.get('/transactions', async (_req, res) => {
  res.json(await store.getAllTransactions());
});

api.post('/transactions', async (req, res) => {
  res.status(201).json(await store.addTransaction(req.body));
});

api.post('/transactions/bulk', async (req, res) => {
  res.status(201).json(await store.addTransactions(req.body.transactions ?? []));
});

api.patch('/transactions/:id', async (req, res) => {
  const updated = await store.updateTransaction(req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: 'Transaction not found' });
  res.json(updated);
});

api.delete('/transactions/:id', async (req, res) => {
  const deleted = await store.deleteTransaction(req.params.id);
  if (!deleted) return res.status(404).json({ error: 'Transaction not found' });
  res.status(204).end();
});

api.delete('/transactions', async (_req, res) => {
  await store.deleteAllTransactions();
  res.status(204).end();
});

api.get('/settings', async (_req, res) => {
  res.json(await store.getSettings());
});

api.put('/settings', async (req, res) => {
  res.json(await store.saveSettings(req.body));
});

api.get('/income', async (_req, res) => {
  res.json(await store.getAllIncome());
});

api.post('/income', async (req, res) => {
  res.status(201).json(await store.addIncome(req.body));
});

api.patch('/income/:id', async (req, res) => {
  const updated = await store.updateIncome(req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: 'Income entry not found' });
  res.json(updated);
});

api.delete('/income/:id', async (req, res) => {
  const deleted = await store.deleteIncome(req.params.id);
  if (!deleted) return res.status(404).json({ error: 'Income entry not found' });
  res.status(204).end();
});

api.delete('/income', async (_req, res) => {
  await store.deleteAllIncome();
  res.status(204).end();
});

api.get('/categories', async (_req, res) => {
  res.json(await store.getCategories());
});

api.post('/categories', async (req, res) => {
  res.status(201).json(await store.addCategory(req.body));
});

api.patch('/categories/:id', async (req, res) => {
  const updated = await store.updateCategory(req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: 'Category not found' });
  res.json(updated);
});

api.delete('/categories/:id', async (req, res) => {
  const deleted = await store.deleteCategory(req.params.id);
  if (!deleted) return res.status(404).json({ error: 'Category not found' });
  res.status(204).end();
});

api.get('/export/json', async (_req, res) => {
  const [transactions, settings, income, categories] = await Promise.all([
    store.getAllTransactions(), store.getSettings(), store.getAllIncome(), store.getCategories(),
  ]);
  res.json({ version: 2, exportedAt: Date.now(), transactions, settings, income, categories });
});

api.get('/export/transactions.csv', (_req, res) => {
  res.download(store.paths.TRANSACTIONS_CSV, 'transactions.csv');
});

api.get('/export/settings.csv', (_req, res) => {
  res.download(store.paths.SETTINGS_CSV, 'settings.csv');
});

api.get('/export/income.csv', (_req, res) => {
  res.download(store.paths.INCOME_CSV, 'income.csv');
});

api.get('/export/categories.csv', (_req, res) => {
  res.download(store.paths.CATEGORIES_CSV, 'categories.csv');
});

api.post('/import/json', async (req, res) => {
  const { transactions = [], settings, mode = 'merge' } = req.body;
  if (mode === 'replace') await store.deleteAllTransactions();
  const cleaned = transactions.map(({ id: _id, ...rest }) => rest);
  const created = await store.addTransactions(cleaned);
  if (settings) await store.saveSettings(settings);
  res.json({ imported: created.length });
});

app.use('/api', api);

// In production, serve the built frontend from the same process so this is a single deployable service.
const distPath = path.join(__dirname, '..', 'dist');
app.use(express.static(distPath));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  res.sendFile(path.join(distPath, 'index.html'), (err) => {
    if (err) next();
  });
});

app.listen(PORT, () => {
  console.log(`Bazaar Flip Tracker API + web server running on http://localhost:${PORT}`);
});
