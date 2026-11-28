import { dedupeKey, suffixDuplicateKeys } from "./dedupe";
import { itemKey } from "./itemKey";
import type { DraftTrade, TradeType } from "./types";

export type ParsedLine =
  | { line: number; raw: string; ok: true; trade: DraftTrade }
  | { line: number; raw: string; ok: false; reason: string };

export type ColumnMapping = {
  item: number;
  type: number;
  qty: number;
  price: number;
  priceIsTotal: boolean;
  date: number | null;
  counterparty: number | null;
  hasHeader: boolean;
};

const num = (s: string) => Number.parseFloat(s.replace(/[,$\s]/g, ""));

// "21:31:29 - 13/07/26 You bought 3x Xanax on Mancua's bazaar at $810,999 each for a total of $2,432,997"
// "17:22:30 - 04/05/25 You sold 11x Card Skimmer on the item market to Rigger69 at $5,786 each for a total of $61,736 after $1,910 in fees"
// Torn shows Torn City Time, which is UTC — parse as UTC (v1 used the browser's local time).
const TORN_RE =
  /^(\d{2}):(\d{2}):(\d{2})\s*-\s*(\d{2})\/(\d{2})\/(\d{2})\s+You\s+(bought|sold)\s+(?:([\d,]+)x|a|an|some)\s+(.+?)\s+on\s+(?:the item market|your bazaar|.+?'s bazaar)(?:\s+(?:from|to)\s+(\S+))?\s+at\s+\$([\d,]+)\s+each\s+for\s+a\s+total\s+of\s+\$([\d,]+)(?:\s+after\s+\$([\d,]+)\s+in\s+fees)?\s*$/i;

const STANDALONE_TS = /^\d{2}:\d{2}:\d{2}\s*-\s*\d{2}\/\d{2}\/\d{2}$/;

function joinTimestampLines(lines: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (STANDALONE_TS.test(lines[i]) && i + 1 < lines.length && !STANDALONE_TS.test(lines[i + 1])) {
      out.push(`${lines[i]} ${lines[i + 1]}`);
      i++;
    } else out.push(lines[i]);
  }
  return out;
}

function draft(fields: {
  itemName: string;
  type: TradeType;
  quantity: number;
  totalPrice: number;
  occurredAt: string;
  fees?: number;
  counterparty?: string | null;
  note?: string | null;
}): DraftTrade {
  const key = itemKey(fields.itemName);
  const base = {
    itemName: fields.itemName.trim(),
    itemKey: key,
    type: fields.type,
    quantity: fields.quantity,
    unitPrice: fields.quantity > 0 ? fields.totalPrice / fields.quantity : 0,
    totalPrice: fields.totalPrice,
    occurredAt: fields.occurredAt,
    source: "paste" as const,
    counterparty: fields.counterparty ?? null,
    note: fields.note ?? null,
    tornItemId: null,
    fees: fields.fees ?? 0,
  };
  return { ...base, dedupeKey: dedupeKey(base) };
}

/** Parse pasted Torn trade log text, one result per (joined) non-empty line. */
export function parseLog(text: string, _now: Date): ParsedLine[] {
  void _now;
  const lines = joinTimestampLines(
    text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean),
  );
  return numberRepeats(lines.map((raw, i): ParsedLine => {
    const m = raw.match(TORN_RE);
    if (!m) return { line: i + 1, raw, ok: false as const, reason: "Not a Torn trade log line — fix it or add the trade by hand" };
    const [, hh, mi, ss, dd, mm, yy, action, qtyStr, item, counterparty, , totalStr, feesStr] = m;
    const quantity = qtyStr ? num(qtyStr) : 1;
    const occurredAt = new Date(Date.UTC(2000 + Number(yy), Number(mm) - 1, Number(dd), Number(hh), Number(mi), Number(ss))).toISOString();
    const fees = feesStr ? num(feesStr) : 0;
    return {
      line: i + 1,
      raw,
      ok: true as const,
      trade: draft({
        itemName: item,
        type: action.toLowerCase() === "sold" ? "sell" : "buy",
        quantity,
        totalPrice: num(totalStr),
        occurredAt,
        fees,
        counterparty: counterparty || null,
        note: fees ? `$${fees.toLocaleString("en-US")} fees deducted` : null,
      }),
    };
  }));
}

/** Give repeated identical trades distinct dedupe keys (see suffixDuplicateKeys). */
function numberRepeats(rows: ParsedLine[]): ParsedLine[] {
  const okRows = rows.filter((r): r is Extract<ParsedLine, { ok: true }> => r.ok);
  const numbered = suffixDuplicateKeys(okRows.map((r) => r.trade));
  const byRow = new Map(okRows.map((r, i) => [r, numbered[i]]));
  return rows.map((r) => (r.ok ? { ...r, trade: byRow.get(r) ?? r.trade } : r));
}

/** Split a CSV/TSV line, honouring double-quoted fields. */
function splitRow(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

export function parseCsv(text: string, mapping: ColumnMapping, now: Date): ParsedLine[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const delimiter = (lines[0] ?? "").includes("\t") ? "\t" : ",";
  const rows = (mapping.hasHeader ? lines.slice(1) : lines).map((l) => splitRow(l, delimiter));
  return numberRepeats(rows.map((cols, i): ParsedLine => {
    const raw = cols.join(" | ");
    const line = i + 1;
    const itemName = cols[mapping.item] ?? "";
    const typeRaw = (cols[mapping.type] ?? "").toLowerCase();
    const type: TradeType | null = /buy|bought/.test(typeRaw) ? "buy" : /sell|sold/.test(typeRaw) ? "sell" : null;
    const quantity = num(cols[mapping.qty] ?? "");
    const price = num(cols[mapping.price] ?? "");
    const dateStr = mapping.date !== null ? cols[mapping.date] : undefined;
    const parsedDate = dateStr ? Date.parse(dateStr) : Number.NaN;
    if (!itemName.trim()) return { line, raw, ok: false as const, reason: "Missing item name" };
    if (!type) return { line, raw, ok: false as const, reason: "Type must be buy or sell" };
    if (!Number.isFinite(quantity) || quantity <= 0) return { line, raw, ok: false as const, reason: "Quantity must be a positive number" };
    if (!Number.isFinite(price) || price < 0) return { line, raw, ok: false as const, reason: "Price must be a number" };
    if (dateStr && Number.isNaN(parsedDate)) return { line, raw, ok: false as const, reason: "Unreadable date" };
    const occurredAt = new Date(Number.isNaN(parsedDate) ? now.getTime() : parsedDate).toISOString();
    const counterparty = mapping.counterparty !== null ? cols[mapping.counterparty] || null : null;
    return {
      line,
      raw,
      ok: true as const,
      trade: draft({ itemName, type, quantity, totalPrice: mapping.priceIsTotal ? price : price * quantity, occurredAt, counterparty }),
    };
  }));
}
