import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { toCsv } from "@/lib/csv";
import { fetchAll } from "@/lib/data/ledger";
import { createClient } from "@/lib/supabase/server";
import type { IncomeRow, TransactionRow } from "@/lib/supabase/types";

/** Downloads of the signed-in user's own rows (RLS applies). */
export async function GET(_request: NextRequest, ctx: RouteContext<"/api/export/[kind]">) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const { kind } = await ctx.params;
  const supabase = await createClient();
  const day = new Date().toISOString().slice(0, 10);

  if (kind === "trades.csv") {
    const rows = await fetchAll<TransactionRow>((a, b) => supabase.from("transactions").select("*").order("occurred_at").range(a, b));
    const csv = toCsv(
      ["occurred_at_tct", "type", "item", "quantity", "unit_price", "total_price", "fees", "counterparty", "source", "note", "torn_log_id", "id"],
      rows.map((r) => [r.occurred_at, r.type, r.item_name, r.quantity, r.unit_price, r.total_price, r.fees, r.counterparty, r.source, r.note, r.torn_log_id, r.id]),
    );
    return file(csv, `bazaar-flip-trades-${day}.csv`, "text/csv; charset=utf-8");
  }

  if (kind === "income.csv") {
    const [rows, { data: cats }] = await Promise.all([
      fetchAll<IncomeRow>((a, b) => supabase.from("income").select("*").order("occurred_at").range(a, b)),
      supabase.from("income_categories").select("id, name"),
    ]);
    const name = new Map((cats ?? []).map((c) => [c.id, c.name]));
    const csv = toCsv(
      ["occurred_at_tct", "amount", "category", "source", "note", "id"],
      rows.map((r) => [r.occurred_at, r.amount, r.category_id ? (name.get(r.category_id) ?? "") : "", r.source, r.note, r.id]),
    );
    return file(csv, `bazaar-flip-income-${day}.csv`, "text/csv; charset=utf-8");
  }

  if (kind === "backup.json") {
    const [transactions, income, { data: categories }, { data: watchlist }, { data: profile }] = await Promise.all([
      fetchAll<TransactionRow>((a, b) => supabase.from("transactions").select("*").order("occurred_at").range(a, b)),
      fetchAll<IncomeRow>((a, b) => supabase.from("income").select("*").order("occurred_at").range(a, b)),
      supabase.from("income_categories").select("*"),
      supabase.from("watchlist").select("*"),
      supabase.from("profiles").select("display_name, torn_name, tax_rate, monthly_goal").eq("id", user.id).maybeSingle(),
    ]);
    const body = JSON.stringify({ app: "bazaar-flip", version: 3, exportedAt: new Date().toISOString(), profile, transactions, income, categories, watchlist }, null, 2);
    return file(body, `bazaar-flip-backup-${day}.json`, "application/json");
  }

  return NextResponse.json({ error: "Unknown export" }, { status: 404 });
}

function file(body: string, name: string, type: string) {
  return new NextResponse(body, {
    headers: { "Content-Type": type, "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
