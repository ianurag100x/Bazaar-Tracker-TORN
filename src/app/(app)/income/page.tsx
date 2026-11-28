import { ShareBar } from "@/components/charts";
import { Hero } from "@/components/shell/Hero";
import { Card, CardHeader, EmptyState, Kpi } from "@/components/ui";
import { requestNow } from "@/lib/clock";
import { fetchAll } from "@/lib/data/ledger";
import { requireUser } from "@/lib/auth";
import { formatMoney, formatTct } from "@/lib/domain/format";
import { createClient } from "@/lib/supabase/server";
import type { IncomeRow } from "@/lib/supabase/types";
import { toTctInput } from "@/lib/validation";
import { deleteCategory, deleteIncome } from "./actions";
import { AddCategoryForm, AddIncomeForm } from "./IncomeForms";

export default async function IncomePage() {
  await requireUser();
  const supabase = await createClient();
  const now = requestNow();
  const [entries, { data: cats }] = await Promise.all([
    fetchAll<IncomeRow>((a, b) => supabase.from("income").select("*").order("occurred_at", { ascending: false }).range(a, b)),
    supabase.from("income_categories").select("*").order("name"),
  ]);
  const categories = cats ?? [];
  const catById = new Map(categories.map((c) => [c.id, c]));
  const total = entries.reduce((s, e) => s + Number(e.amount), 0);
  const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const month = entries.filter((e) => Date.parse(e.occurred_at) >= monthStart).reduce((s, e) => s + Number(e.amount), 0);
  const byCat = new Map<string, number>();
  for (const e of entries) byCat.set(e.category_id ?? "none", (byCat.get(e.category_id ?? "none") ?? 0) + Number(e.amount));
  const shares = [...byCat.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id, v]) => ({ key: id, name: catById.get(id)?.name ?? "Uncategorized", pct: total ? (v / total) * 100 : 0, value: v, color: catById.get(id)?.color ?? "var(--faint)" }));

  return (
    <>
      <Hero active="income" title="Other income" subtitle="Giveaways, payouts and anything else that isn't a trade · kept separate from flip profit" />
      <main className="flex flex-col gap-3.5 px-6 pb-7 pt-[22px]">
        <section aria-label="Income totals" className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-3">
          <Kpi label="Total other income" value={formatMoney(total, { compact: true })} highlight />
          <Kpi label="This month" value={formatMoney(month, { compact: true })} />
          <Kpi label="Entries" value={entries.length.toLocaleString("en-US")} />
          <Kpi label="Top category" value={shares[0]?.name ?? "—"} />
        </section>

        <div className="flex flex-wrap items-start gap-3.5">
          <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-3.5">
            <Card label="Add income">
              <h2 className="text-[18px] font-semibold">Add income</h2>
              <AddIncomeForm categories={categories.map((c) => ({ id: c.id, name: c.name }))} now={toTctInput(now.toISOString())} />
            </Card>
            <Card label="Categories">
              <CardHeader title="Categories" subtitle="Deleting a category makes its entries Uncategorized." />
              {shares.length > 0 && <ShareBar parts={shares} label="Income by category" />}
              <div className="flex flex-wrap gap-2">
                {categories.map((c) => (
                  <form key={c.id} action={deleteCategory} className="flex items-center gap-1.5 rounded-full border border-line-strong py-1 pl-2 pr-1">
                    <span className="size-3 rounded-full" style={{ background: c.color }} />
                    <span className="text-[12.5px]">{c.name}</span>
                    <span className="num text-[12px] text-faint">{formatMoney(byCat.get(c.id) ?? 0, { compact: true })}</span>
                    <input type="hidden" name="id" value={c.id} />
                    <button type="submit" aria-label={`Delete category ${c.name}`} className="rounded-full px-1.5 text-faint hover:text-loss">
                      ×
                    </button>
                  </form>
                ))}
                {categories.length === 0 && <p className="text-[13px] text-muted">No categories yet.</p>}
              </div>
              <AddCategoryForm />
            </Card>
          </div>

          <Card label="Income entries" className="flex-[1.6_1_480px] gap-1.5">
            <CardHeader title="Entries" />
            {entries.length === 0 ? (
              <EmptyState title="No income logged yet" body="Add a giveaway prize, a donation or a payout. It's tracked separately from flipping." />
            ) : (
              entries.slice(0, 200).map((e) => {
                const c = e.category_id ? catById.get(e.category_id) : undefined;
                return (
                  <div key={e.id} className="flex flex-wrap items-center gap-3 border-t border-line py-2.5 text-[13.5px]">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-inset px-2.5 py-[3px] text-[12px]">
                      <span className="size-2 rounded-full" style={{ background: c?.color ?? "var(--faint)" }} />
                      {c?.name ?? "Uncategorized"}
                    </span>
                    <span className="num font-semibold text-profit">+{formatMoney(Number(e.amount), { compact: true })}</span>
                    <span className="text-muted">{e.source}</span>
                    {e.note && <span className="text-[12px] text-faint">— {e.note}</span>}
                    <span className="num ml-auto text-[12px] text-faint">{formatTct(e.occurred_at, "datetime")}</span>
                    <form action={deleteIncome}>
                      <input type="hidden" name="id" value={e.id} />
                      <button type="submit" aria-label={`Delete income from ${e.source}`} className="text-[12px] text-faint hover:text-loss">
                        Delete
                      </button>
                    </form>
                  </div>
                );
              })
            )}
          </Card>
        </div>
      </main>
    </>
  );
}
