import type { TxType } from './db';

export interface ParsedRow {
  lineNumber: number;
  raw: string;
  itemName: string;
  type: TxType | '';
  quantity: number | null;
  unitPrice: number | null;
  totalPrice: number | null;
  timestamp: number;
  valid: boolean;
  error?: string;
  counterparty?: string;
  note?: string;
}

const num = (s: string) => parseFloat(s.replace(/,/g, ''));

// Ordered list of regex strategies for common bazaar-flip chat/log phrasings.
// Each returns {type, qty, item, total, unit?, timestamp?, counterparty?, note?} or null if it doesn't match.
type Match = {
  type: TxType; qty: number; item: string; total?: number; unit?: number;
  timestamp?: number; counterparty?: string; note?: string;
};

// "21:31:29 - 13/07/26 You bought 3x Xanax on Mancua's bazaar at $810,999 each for a total of $2,432,997"
// "09:10:05 - 15/07/26 You bought 126x Car Battery on the item market from nulltracer at $300 each for a total of $37,800"
// "08:49:30 - 15/07/26 You sold 7832x Bottle of Beer on your bazaar to MattchaMcCloud at $989 each for a total of $7,745,848"
// "17:22:30 - 04/05/25 You sold 11x Card Skimmer on the item market to Rigger69 at $5,786 each for a total of $61,736 after $1,910 in fees"
// "01:44:38 - 19/07/26 You bought some Cough Syrup on Cabooose's bazaar at $1 each for a total of $1" (no explicit qty = 1)
// "01:44:29 - 19/07/26 You bought a Bottle of Champagne on Chiaotzu's bazaar at $1 each for a total of $1" (article = 1)
const TORN_RE =
  /^(\d{2}):(\d{2}):(\d{2})\s*-\s*(\d{2})\/(\d{2})\/(\d{2})\s+You\s+(bought|sold)\s+(?:([\d,]+)x|a|an|some)\s+(.+?)\s+on\s+(?:the item market|your bazaar|.+?'s bazaar)(?:\s+(?:from|to)\s+(\S+))?\s+at\s+\$([\d,]+)\s+each\s+for\s+a\s+total\s+of\s+\$([\d,]+)(?:\s+after\s+\$([\d,]+)\s+in\s+fees)?\s*$/i;

const STRATEGIES: Array<(line: string) => Match | null> = [
  (line) => {
    const m = line.match(TORN_RE);
    if (!m) return null;
    const [, hh, mi, ss, dd, mm, yy, action, qtyStr, item, counterparty, , totalStr, feesStr] = m;
    const qty = qtyStr ? num(qtyStr) : 1;
    const total = num(totalStr); // already net of fees per the log line, when fees are present
    const year = 2000 + parseInt(yy, 10);
    const timestamp = new Date(
      year, parseInt(mm, 10) - 1, parseInt(dd, 10), parseInt(hh, 10), parseInt(mi, 10), parseInt(ss, 10)
    ).getTime();
    const note = feesStr ? `$${feesStr} fees deducted` : undefined;
    return {
      type: action.toLowerCase() === 'sold' ? 'sell' : 'buy',
      qty,
      item: item.trim(),
      total,
      unit: total / qty, // effective per-unit price, net of any fees
      timestamp,
      counterparty: counterparty || undefined,
      note,
    };
  },
  // "Bought 64x Enchanted Redstone for 123,456 coins (1,929.0 each)"
  (line) => {
    const m = line.match(
      /(Bought|Purchased|Sold)\s+([\d,]+)x?\s+(.+?)\s+for\s+([\d,]+(?:\.\d+)?)\s*coins?(?:\s*\(([\d,]+(?:\.\d+)?)\s*(?:each|\/ea|per))?/i
    );
    if (!m) return null;
    const action = m[1].toLowerCase();
    return {
      type: action === 'sold' ? 'sell' : 'buy',
      qty: num(m[2]),
      item: m[3].trim(),
      total: num(m[4]),
      unit: m[5] ? num(m[5]) : undefined,
    };
  },
  // "[BAZAAR] Sell offer filled: 64x Enchanted Redstone @ 1929 each"
  (line) => {
    const m = line.match(
      /(Buy order|Sell offer|Buy|Sell).{0,20}?(?:filled|fulfilled)?:?\s+([\d,]+)x?\s+(.+?)\s*@\s*([\d,]+(?:\.\d+)?)\s*(?:each|\/ea)?/i
    );
    if (!m) return null;
    const action = m[1].toLowerCase();
    const isBuy = action.includes('buy');
    const qty = num(m[2]);
    const unit = num(m[4]);
    return { type: isBuy ? 'buy' : 'sell', qty, item: m[3].trim(), unit, total: qty * unit };
  },
  // "Enchanted Redstone | BUY | 64 | 1929" or similar pipe-delimited
  (line) => {
    const parts = line.split('|').map((p) => p.trim());
    if (parts.length < 4) return null;
    const typeIdx = parts.findIndex((p) => /^(buy|sell|bought|sold)$/i.test(p));
    if (typeIdx === -1) return null;
    const item = parts[0] === parts[typeIdx] ? parts[1] : parts[0];
    const nums = parts.filter((p) => /^[\d,.]+$/.test(p)).map(num);
    if (nums.length < 2) return null;
    const isBuy = /buy|bought/i.test(parts[typeIdx]);
    const [qty, unit] = nums;
    return { type: isBuy ? 'buy' : 'sell', qty, item, unit, total: qty * unit };
  },
];

function tryTimestamp(line: string, fallback: number): number {
  // ISO date, or [HH:MM:SS], or epoch millis anywhere in the line
  const iso = line.match(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?/);
  if (iso) {
    const t = new Date(iso[0].replace(' ', 'T')).getTime();
    if (!Number.isNaN(t)) return t;
  }
  return fallback;
}

const STANDALONE_TIMESTAMP_RE = /^\d{2}:\d{2}:\d{2}\s*-\s*\d{2}\/\d{2}\/\d{2}$/;

/** Some log exports put the timestamp on its own line, separate from the action line. Rejoin them. */
function mergeStandaloneTimestamps(lines: string[]): string[] {
  const merged: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (STANDALONE_TIMESTAMP_RE.test(lines[i]) && i + 1 < lines.length && !STANDALONE_TIMESTAMP_RE.test(lines[i + 1])) {
      merged.push(`${lines[i]} ${lines[i + 1]}`);
      i++;
    } else {
      merged.push(lines[i]);
    }
  }
  return merged;
}

/** Rewrites pasted text so any "[timestamp]\nlog line" pairs become a single "[timestamp] log line" line. */
export function normalizeLogText(text: string): string {
  const rawLines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  return mergeStandaloneTimestamps(rawLines).join('\n');
}

export function parseLogText(text: string): ParsedRow[] {
  const rawLines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const lines = mergeStandaloneTimestamps(rawLines);
  const now = Date.now();
  return lines.map((raw, i) => {
    for (const strat of STRATEGIES) {
      const m = strat(raw);
      if (m) {
        const unit = m.unit ?? (m.total !== undefined ? m.total / m.qty : undefined);
        const total = m.total ?? (m.unit !== undefined ? m.unit * m.qty : undefined);
        if (unit === undefined || total === undefined || Number.isNaN(unit) || Number.isNaN(total)) {
          return {
            lineNumber: i + 1, raw, itemName: m.item, type: m.type, quantity: m.qty,
            unitPrice: null, totalPrice: null, timestamp: now, valid: false, error: 'Could not resolve price',
          };
        }
        return {
          lineNumber: i + 1, raw, itemName: m.item, type: m.type, quantity: m.qty,
          unitPrice: unit, totalPrice: total,
          timestamp: m.timestamp ?? tryTimestamp(raw, now - (lines.length - i) * 1000),
          valid: true,
          counterparty: m.counterparty,
          note: m.note,
        };
      }
    }
    return {
      lineNumber: i + 1, raw, itemName: '', type: '', quantity: null, unitPrice: null,
      totalPrice: null, timestamp: now, valid: false, error: 'No pattern matched — fix manually or use column import',
    };
  });
}

// --- Delimited (CSV/TSV) fallback with manual column mapping ---

export interface ColumnMapping {
  itemCol: number;
  typeCol: number;
  qtyCol: number;
  priceCol: number; // treated as unit price
  priceIsTotal: boolean;
  dateCol: number | null;
  counterpartyCol: number | null;
  hasHeader: boolean;
}

export function detectDelimiter(text: string): ',' | '\t' {
  const firstLine = text.split('\n')[0] ?? '';
  return firstLine.includes('\t') ? '\t' : ',';
}

export function splitDelimited(text: string, delimiter: string): string[][] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.split(delimiter).map((c) => c.trim().replace(/^"|"$/g, '')));
}

export function parseWithMapping(rows: string[][], mapping: ColumnMapping): ParsedRow[] {
  const dataRows = mapping.hasHeader ? rows.slice(1) : rows;
  const now = Date.now();
  return dataRows.map((cols, i) => {
    const itemName = cols[mapping.itemCol]?.trim() ?? '';
    const typeRaw = (cols[mapping.typeCol] ?? '').toLowerCase();
    const type: TxType | '' = /buy|bought/.test(typeRaw) ? 'buy' : /sell|sold/.test(typeRaw) ? 'sell' : '';
    const qty = num(cols[mapping.qtyCol] ?? '');
    const priceVal = num(cols[mapping.priceCol] ?? '');
    const unitPrice = mapping.priceIsTotal ? priceVal / qty : priceVal;
    const totalPrice = mapping.priceIsTotal ? priceVal : priceVal * qty;
    const dateStr = mapping.dateCol !== null ? cols[mapping.dateCol] : undefined;
    const parsedDate = dateStr ? new Date(dateStr).getTime() : NaN;
    const timestamp = Number.isNaN(parsedDate) ? now - (dataRows.length - i) * 1000 : parsedDate;
    const valid = !!itemName && !!type && !Number.isNaN(qty) && qty > 0 && !Number.isNaN(unitPrice) && unitPrice >= 0;
    const counterparty = mapping.counterpartyCol !== null ? cols[mapping.counterpartyCol]?.trim() || undefined : undefined;
    return {
      lineNumber: i + 1,
      raw: cols.join(' | '),
      itemName,
      type,
      quantity: Number.isNaN(qty) ? null : qty,
      unitPrice: Number.isNaN(unitPrice) ? null : unitPrice,
      totalPrice: Number.isNaN(totalPrice) ? null : totalPrice,
      timestamp,
      valid,
      error: valid ? undefined : 'Missing or invalid required field',
      counterparty,
    };
  });
}
