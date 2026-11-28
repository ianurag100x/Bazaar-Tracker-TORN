import { z } from "zod";
import { itemKey } from "@/lib/domain/itemKey";

/** A `datetime-local` value has no zone; the app treats it as Torn City Time (UTC). */
export function parseTctInput(value: string): string | null {
  const m = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m;
  const t = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s ?? 0));
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

/** ISO → value for a datetime-local input, in TCT. */
export function toTctInput(iso: string): string {
  return new Date(iso).toISOString().slice(0, 16);
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

export const tradeFormSchema = z
  .object({
    itemName: z.string().trim().min(1, "Item name is required").max(100, "Item name is too long"),
    type: z.enum(["buy", "sell"], { error: "Choose buy or sell" }),
    quantity: z.coerce.number({ error: "Quantity must be a number" }).positive("Quantity must be more than 0").max(1e9, "Quantity is too large"),
    price: z.coerce.number({ error: "Price must be a number" }).min(0, "Price can't be negative").max(1e13, "Price is too large"),
    priceMode: z.enum(["unit", "total"]).default("unit"),
    occurredAt: z.string().transform((v, ctx) => {
      const iso = parseTctInput(v);
      if (!iso) {
        ctx.addIssue({ code: "custom", message: "Enter a valid date and time" });
        return z.NEVER;
      }
      return iso;
    }),
    counterparty: optionalText(60),
    note: optionalText(300),
  })
  .transform((v) => {
    const totalPrice = v.priceMode === "total" ? v.price : v.price * v.quantity;
    return {
      itemName: v.itemName,
      itemKey: itemKey(v.itemName),
      type: v.type,
      quantity: v.quantity,
      unitPrice: v.priceMode === "total" ? v.price / v.quantity : v.price,
      totalPrice,
      occurredAt: v.occurredAt,
      counterparty: v.counterparty,
      note: v.note,
    };
  });

export type TradeInput = z.output<typeof tradeFormSchema>;

/** "$50,000,000" → 50000000 ; "" → null */
const moneyOrNull = z
  .string()
  .optional()
  .transform((v, ctx) => {
    const s = (v ?? "").replace(/[$,\s]/g, "");
    if (s === "") return null;
    const n = Number(s);
    if (!Number.isFinite(n) || n < 0) {
      ctx.addIssue({ code: "custom", message: "Enter a positive amount" });
      return z.NEVER;
    }
    return n;
  });

export const settingsSchema = z.object({
  displayName: optionalText(40).transform((v) => v),
  tornName: optionalText(40),
  taxPct: z.coerce.number({ error: "Tax rate must be a number" }).min(0, "Tax rate can't be negative").lt(100, "Tax rate must be below 100%"),
  monthlyGoal: moneyOrNull,
}).transform((v) => ({
  displayName: v.displayName,
  tornName: v.tornName,
  taxRate: Math.round(v.taxPct * 1e6) / 1e8,
  monthlyGoal: v.monthlyGoal,
}));

export const incomeFormSchema = z.object({
  amount: z
    .string()
    .transform((v) => Number(v.replace(/[$,\s]/g, "")))
    .pipe(z.number({ error: "Amount must be a number" }).positive("Amount must be more than 0").max(1e13)),
  source: z.string().trim().min(1, "Say where it came from").max(80),
  categoryId: z
    .string()
    .optional()
    .transform((v) => (v ? v : null))
    .pipe(z.uuid().nullable()),
  note: optionalText(300),
  occurredAt: z.string().transform((v, ctx) => {
    const iso = parseTctInput(v);
    if (!iso) {
      ctx.addIssue({ code: "custom", message: "Enter a valid date and time" });
      return z.NEVER;
    }
    return iso;
  }),
});

export const uuidSchema = z.uuid("Invalid id");

export type ActionState = { ok: boolean; message: string };
export const idle: ActionState = { ok: false, message: "" };

/** First validation message, for showing next to a form. */
export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Check the form and try again.";
}

export function formObject(fd: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string") out[k] = v;
  return out;
}
