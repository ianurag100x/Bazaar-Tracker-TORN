export type TxType = 'buy' | 'sell';
export type TxSource = 'manual' | 'import';

export interface Transaction {
  id?: string;
  itemName: string;
  type: TxType;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  timestamp: number; // epoch ms
  source: TxSource;
  counterparty?: string; // buyer/seller name, when known
  note?: string;
}

export interface AppSettings {
  bazaarTaxRate: number; // fraction, e.g. 0.0125 for 1.25%
}

export interface Category {
  id?: string;
  name: string;
  color: string; // hex
}

export interface IncomeEntry {
  id?: string;
  amount: number;
  categoryId?: string;
  source: string;
  note?: string;
  timestamp: number;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  });
  if (!res.ok) {
    let message = `Request to ${path} failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      // ignore — not all error responses are JSON
    }
    throw new Error(message);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export async function getSettings(): Promise<AppSettings> {
  return request<AppSettings>('/settings');
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await request('/settings', { method: 'PUT', body: JSON.stringify(settings) });
}

export async function addTransaction(tx: Transaction): Promise<Transaction> {
  return request<Transaction>('/transactions', { method: 'POST', body: JSON.stringify(tx) });
}

export async function addTransactions(txs: Transaction[]): Promise<Transaction[]> {
  return request<Transaction[]>('/transactions/bulk', { method: 'POST', body: JSON.stringify({ transactions: txs }) });
}

export async function updateTransaction(id: string, changes: Partial<Transaction>): Promise<void> {
  await request(`/transactions/${id}`, { method: 'PATCH', body: JSON.stringify(changes) });
}

export async function deleteTransaction(id: string): Promise<void> {
  await request(`/transactions/${id}`, { method: 'DELETE' });
}

export async function deleteAllTransactions(): Promise<void> {
  await request('/transactions', { method: 'DELETE' });
}

export async function getAllTransactions(): Promise<Transaction[]> {
  const txs = await request<Transaction[]>('/transactions');
  return txs.sort((a, b) => b.timestamp - a.timestamp);
}

export async function getAllIncome(): Promise<IncomeEntry[]> {
  const entries = await request<IncomeEntry[]>('/income');
  return entries.sort((a, b) => b.timestamp - a.timestamp);
}

export async function addIncome(entry: IncomeEntry): Promise<IncomeEntry> {
  return request<IncomeEntry>('/income', { method: 'POST', body: JSON.stringify(entry) });
}

export async function updateIncome(id: string, changes: Partial<IncomeEntry>): Promise<void> {
  await request(`/income/${id}`, { method: 'PATCH', body: JSON.stringify(changes) });
}

export async function deleteIncome(id: string): Promise<void> {
  await request(`/income/${id}`, { method: 'DELETE' });
}

export async function deleteAllIncome(): Promise<void> {
  await request('/income', { method: 'DELETE' });
}

export async function getCategories(): Promise<Category[]> {
  return request<Category[]>('/categories');
}

export async function addCategory(category: Category): Promise<Category> {
  return request<Category>('/categories', { method: 'POST', body: JSON.stringify(category) });
}

export async function updateCategory(id: string, changes: Partial<Category>): Promise<void> {
  await request(`/categories/${id}`, { method: 'PATCH', body: JSON.stringify(changes) });
}

export async function deleteCategory(id: string): Promise<void> {
  await request(`/categories/${id}`, { method: 'DELETE' });
}

export async function exportAllData(): Promise<string> {
  const bundle = await request('/export/json');
  return JSON.stringify(bundle, null, 2);
}

export async function importAllData(json: string, mode: 'merge' | 'replace'): Promise<number> {
  const parsed = JSON.parse(json);
  const result = await request<{ imported: number }>('/import/json', {
    method: 'POST',
    body: JSON.stringify({ transactions: parsed.transactions ?? [], settings: parsed.settings, mode }),
  });
  return result.imported;
}

/** Direct download links for the raw CSV files backing the app. */
export const csvDownloadUrls = {
  transactions: '/api/export/transactions.csv',
  settings: '/api/export/settings.csv',
  income: '/api/export/income.csv',
  categories: '/api/export/categories.csv',
};
