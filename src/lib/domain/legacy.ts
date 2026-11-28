import { z } from "zod";
import { dedupeKey } from "./dedupe";
import { itemKey } from "./itemKey";
import type { DraftTrade } from "./types";

const txSchema = z.object({
  id: z.string().min(1),
  itemName: z.string().min(1),
  type: z.enum(["buy", "sell"]),
  quantity: z.number().positive(),
  unitPrice: z.number().nonnegative(),
  totalPrice: z.number().nonnegative(),
  timestamp: z.number(),
  source: z.string().optional(),
  counterparty: z.string().nullish(),
  note: z.string().nullish(),
});
const categorySchema = z.object({ id: z.string().min(1), name: z.string().min(1), color: z.string().min(1) });
const incomeSchema = z.object({
  id: z.string().min(1),
  amount: z.number(),
  categoryId: z.string().nullish(),
  source: z.string(),
  note: z.string().nullish(),
  timestamp: z.number(),
});
const backupSchema = z.object({
  transactions: z.array(z.unknown()),
  settings: z.object({ bazaarTaxRate: z.number().optional() }).partial().optional(),
  income: z.array(z.unknown()).optional(),
  categories: z.array(z.unknown()).optional(),
});

export type LegacyImport = {
  transactions: (DraftTrade & { id: string })[];
  categories: { id: string; name: string; color: string }[];
  income: { id: string; amount: number; categoryId: string | null; source: string; note: string | null; occurredAt: string }[];
  taxRate: number;
  /** Rows that failed validation (kept out of the import). */
  skipped: number;
  /** Rows dropped because an earlier row in the file is the same trade (same dedupe key). */
  duplicates: number;
};

const FEES_NOTE = /\$([\d,]+) fees deducted/;

/**
 * Map a v1 JSON backup (Settings → Export JSON backup in the old app) to v2 rows.
 * Original UUIDs are kept so re-importing the same file never duplicates.
 * `shiftHours` corrects pasted-log rows (v1 source "import") that v1 parsed in the
 * browser's local time instead of Torn City Time (UTC).
 */
export function mapLegacyBackup(json: unknown, opts: { shiftHours?: number } = {}): LegacyImport {
  const parsed = backupSchema.safeParse(json);
  if (!parsed.success) throw new Error("Not a Bazaar Flip v1 backup");
  const shiftMs = (opts.shiftHours ?? 0) * 3_600_000;

  let skipped = 0;
  let duplicates = 0;
  const seen = new Set<string>();
  const transactions: LegacyImport["transactions"] = [];
  for (const row of parsed.data.transactions) {
    const r = txSchema.safeParse(row);
    if (!r.success) {
      skipped++;
      continue;
    }
    const t = r.data;
    const shifted = t.source === "import" ? t.timestamp + shiftMs : t.timestamp;
    const feesMatch = t.note?.match(FEES_NOTE);
    const base = {
      itemName: t.itemName.trim(),
      itemKey: itemKey(t.itemName),
      type: t.type,
      quantity: t.quantity,
      unitPrice: t.unitPrice,
      totalPrice: t.totalPrice,
      occurredAt: new Date(shifted).toISOString(),
      source: "legacy" as const,
      counterparty: t.counterparty ?? null,
      note: t.note ?? null,
      tornItemId: null,
      fees: feesMatch ? Number(feesMatch[1].replace(/,/g, "")) : 0,
    };
    const key = dedupeKey(base);
    if (seen.has(key)) {
      duplicates++;
      continue;
    }
    seen.add(key);
    transactions.push({ ...base, id: t.id, dedupeKey: key });
  }

  const categories: LegacyImport["categories"] = [];
  for (const row of parsed.data.categories ?? []) {
    const r = categorySchema.safeParse(row);
    if (r.success) categories.push(r.data);
    else skipped++;
  }
  const categoryIds = new Set(categories.map((c) => c.id));

  const income: LegacyImport["income"] = [];
  for (const row of parsed.data.income ?? []) {
    const r = incomeSchema.safeParse(row);
    if (!r.success) {
      skipped++;
      continue;
    }
    const e = r.data;
    income.push({
      id: e.id,
      amount: e.amount,
      categoryId: e.categoryId && categoryIds.has(e.categoryId) ? e.categoryId : null,
      source: e.source,
      note: e.note ?? null,
      occurredAt: new Date(e.timestamp).toISOString(),
    });
  }

  return { transactions, categories, income, taxRate: parsed.data.settings?.bazaarTaxRate ?? 0, skipped, duplicates };
}
