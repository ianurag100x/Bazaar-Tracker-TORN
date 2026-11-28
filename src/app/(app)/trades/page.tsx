import Link from "next/link";
import { Download, Plus, Search, Close } from "@/components/icons";
import { DeleteTradeButton, TradeForm } from "@/components/forms";
import { Hero } from "@/components/shell/Hero";
import { btn, Card, EmptyState, TypeTag, cx } from "@/components/ui";
import { requestNow } from "@/lib/clock";
import { getLedger } from "@/lib/data/ledger";
import { formatMoney, formatTct } from "@/lib/domain/format";
import type { Trade } from "@/lib/domain/types";
import { toTctInput } from "@/lib/validation";

const PAGE_SIZE = 25;
const SOURCE_LABEL: Record<Trade["source"], string> = { torn_api: "Torn API", paste: "Pasted log", manual: "Manual", legacy: "Old tracker" };
const RANGES: Record<string, number> = { "7": 7, "30": 30, "90": 90 };

function str(v: string | string[] | undefined): string {
  return typeof v === "string" ? v : "";
}

export default async function TradesPage({ searchParams }: PageProps<"/trades">) {
  const sp = await searchParams;
  const q = str(sp.q).trim();
  const type = str(sp.type);
  const source = str(sp.source);
  const range = str(sp.range);
  const page = Math.max(1, Number(str(sp.page)) || 1);
  const txId = str(sp.tx);
  const adding = str(sp.add) === "1";

  const ledger = await getLedger();
  const { trades, fifo } = ledger;
  const now = requestNow().getTime();

  const profitBySell = new Map<string, number>();
  for (const f of fifo.flips) profitBySell.set(f.sellId, (profitBySell.get(f.sellId) ?? 0) + f.profit);

  const qLower = q.toLowerCase();
  const filtered = trades
    .filter((t) => (type === "buy" || type === "sell" ? t.type === type : true))
    .filter((t) => (source in SOURCE_LABEL ? t.source === source : true))
    .filter((t) => (RANGES[range] ? Date.parse(t.occurredAt) >= now - RANGES[range] * 86_400_000 : true))
    .filter((t) => (qLower ? t.itemName.toLowerCase().includes(qLower) || (t.counterparty ?? "").toLowerCase().includes(qLower) : true))
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

  const bought = filtered.filter((t) => t.type === "buy").reduce((s, t) => s + t.totalPrice, 0);
  const sold = filtered.filter((t) => t.type === "sell").reduce((s, t) => s + t.totalPrice, 0);
  const matched = filtered.filter((t) => t.type === "sell").reduce((s, t) => s + (profitBySell.get(t.id) ?? 0), 0);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const pageRows = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const baseParams = { q, type, source, range };
  const href = (extra: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...baseParams, ...extra })) if (v !== undefined && v !== "") p.set(k, String(v));
    const s = p.toString();
    return `/trades${s ? `?${s}` : ""}`;
  };

  const selected = txId ? trades.find((t) => t.id === txId) : undefined;
  const knownItems = [...new Set(trades.map((t) => t.itemName))].sort();
  const prefill = {
    itemName: str(sp.item) || undefined,
    type: (str(sp.ttype) === "sell" ? "sell" : "buy") as "buy" | "sell",
    quantity: Number(str(sp.qty)) || undefined,
    occurredAt: str(sp.at) ? toTctInput(str(sp.at)) : toTctInput(new Date().toISOString()),
  };

  const display: ({ kind: "day"; id: string; at: string } | { kind: "trade"; trade: Trade })[] = [];
  for (const t of pageRows) {
    const prev = display.findLast((d) => d.kind === "trade");
    if (!prev || prev.kind !== "trade" || formatTct(prev.trade.occurredAt, "short") !== formatTct(t.occurredAt, "short")) display.push({ kind: "day", id: t.id, at: t.occurredAt });
    display.push({ kind: "trade", trade: t });
  }
  return (
    <>
      <Hero active="trades" title="Trades" subtitle={`Every buy and sell · ${trades.length.toLocaleString("en-US")} on record · times in Torn City Time`} />
      <main className="flex flex-col gap-3.5 px-6 pb-7 pt-[22px]">
        <form method="get" action="/trades" className="flex flex-wrap items-center gap-2.5 rounded-[20px] border border-card-border bg-card p-3.5">
          <label className="flex min-h-[42px] flex-[1_1_240px] items-center gap-2 rounded-full bg-inset px-3.5 text-muted">
            <Search />
            <span className="sr-only">Search item or trader</span>
            <input name="q" defaultValue={q} placeholder="Search item or trader" className="min-w-0 flex-1 bg-transparent text-text focus:outline-none" />
          </label>
          <select name="type" defaultValue={type} aria-label="Type" className="min-h-[42px] rounded-full border border-line-strong bg-card px-3.5 text-[13px]">
            <option value="">Buys &amp; sells</option>
            <option value="buy">Buys</option>
            <option value="sell">Sells</option>
          </select>
          <select name="source" defaultValue={source} aria-label="Source" className="min-h-[42px] rounded-full border border-line-strong bg-card px-3.5 text-[13px]">
            <option value="">All sources</option>
            {Object.entries(SOURCE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select name="range" defaultValue={range} aria-label="Date range" className="min-h-[42px] rounded-full border border-line-strong bg-card px-3.5 text-[13px]">
            <option value="">All time</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
          </select>
          <button type="submit" className={btn("outline")}>
            Apply
          </button>
          <div className="ml-auto flex gap-2">
            <a href="/api/export/trades.csv" className={btn("outline")}>
              <Download className="size-3.5" /> Export CSV
            </a>
            <Link href={href({ add: 1 })} className={btn("primary")}>
              <Plus className="size-3.5" /> Add trade
            </Link>
          </div>
        </form>

        <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
          <span>{filtered.length.toLocaleString("en-US")} trades</span>
          <span className="rounded-full bg-card px-2.5 py-1">
            Bought <strong className="num font-medium text-text">{formatMoney(bought, { compact: true })}</strong>
          </span>
          <span className="rounded-full bg-card px-2.5 py-1">
            Sold <strong className="num font-medium text-text">{formatMoney(sold, { compact: true })}</strong>
          </span>
          <span className="rounded-full bg-accent px-2.5 py-1 text-accent-ink">
            Matched profit <strong className="num font-semibold">{formatMoney(matched, { compact: true, signed: true })}</strong>
          </span>
        </div>

        <div className="flex flex-wrap items-start gap-3.5">
          <Card label="Trade ledger" className="flex-[2.4_1_640px] gap-1.5 px-5 py-4">
            {filtered.length === 0 ? (
              <EmptyState title="No trades match" body="Try clearing the search or filters, or add a trade by hand." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] border-collapse text-[13.5px]">
                  <thead>
                    <tr className="text-left text-[12.5px] text-muted">
                      <th className="py-2.5 pr-2 font-medium">Time</th>
                      <th className="px-2 font-medium">Type</th>
                      <th className="px-2 font-medium">Item</th>
                      <th className="px-2 text-right font-medium">Qty</th>
                      <th className="px-2 text-right font-medium">Unit price</th>
                      <th className="px-2 text-right font-medium">Total</th>
                      <th className="px-2 font-medium">Trader</th>
                      <th className="px-2 font-medium">Source</th>
                      <th className="pl-2 text-right font-medium">Profit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {display.map((d) => {
                      if (d.kind === "day")
                        return (
                          <tr key={`d-${d.id}`}>
                            <td colSpan={9} className="pb-2 pt-4 text-[12.5px] font-semibold">
                              {formatTct(d.at, "long")}
                            </td>
                          </tr>
                        );
                      const t = d.trade;
                      const p = t.type === "sell" ? profitBySell.get(t.id) : undefined;
                      return (
                        <tr key={t.id} className={cx("border-t border-line", t.id === txId && "bg-inset shadow-[inset_3px_0_0_var(--sell)]")}>
                          <td className="num py-2.5 pr-2 text-muted">
                            <Link href={href({ page: current, tx: t.id })} className="hover:underline">
                              {formatTct(t.occurredAt, "time")}
                            </Link>
                          </td>
                          <td className="px-2">
                            <TypeTag type={t.type} />
                          </td>
                          <td className="px-2 font-semibold">
                            <Link href={href({ page: current, tx: t.id })} className="hover:underline">
                              {t.itemName}
                            </Link>
                          </td>
                          <td className="num px-2 text-right text-muted">{t.quantity.toLocaleString("en-US")}</td>
                          <td className="num px-2 text-right text-muted">{formatMoney(t.unitPrice)}</td>
                          <td className="num px-2 text-right">{formatMoney(t.totalPrice, { compact: true })}</td>
                          <td className="px-2 text-muted">{t.counterparty ?? "—"}</td>
                          <td className="px-2">
                            <span className="rounded-md bg-inset px-2 py-[3px] text-[12px] text-muted">{SOURCE_LABEL[t.source]}</span>
                          </td>
                          <td className={cx("num pl-2 text-right font-semibold", p === undefined ? "text-faint" : p >= 0 ? "text-profit" : "text-loss")}>
                            {p === undefined ? "—" : formatMoney(p, { compact: true, signed: true })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {pages > 1 && (
              <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-2.5 border-t border-line pt-3 text-[13px] text-muted">
                <span>
                  {(current - 1) * PAGE_SIZE + 1}–{Math.min(current * PAGE_SIZE, filtered.length)} of {filtered.length.toLocaleString("en-US")}
                </span>
                <div className="flex gap-1">
                  {current > 1 && (
                    <Link href={href({ page: current - 1 })} className={btn("outline", "sm")}>
                      ‹ Prev
                    </Link>
                  )}
                  <span className="flex min-h-[34px] items-center px-2">
                    Page {current} of {pages}
                  </span>
                  {current < pages && (
                    <Link href={href({ page: current + 1 })} className={btn("outline", "sm")}>
                      Next ›
                    </Link>
                  )}
                </div>
              </nav>
            )}
          </Card>

          {(selected || adding) && (
            <aside aria-label={adding ? "Add a trade" : "Trade details"} className="flex min-w-0 flex-[1_1_340px] flex-col gap-3.5 rounded-[22px] border-2 border-accent bg-card p-5">
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex flex-col gap-1.5">
                  {selected && <TypeTag type={selected.type} />}
                  <h2 className="text-[20px] font-medium">{adding ? "Add a trade" : selected?.itemName}</h2>
                  {selected && <span className="text-[13px] text-muted">From {SOURCE_LABEL[selected.source]} · {formatTct(selected.occurredAt, "datetime")} TCT</span>}
                </div>
                <Link href={href({ page: current })} aria-label="Close" className="flex size-9 items-center justify-center rounded-full bg-inset text-muted">
                  <Close />
                </Link>
              </div>
              {adding ? (
                <TradeForm key="add" defaults={{ ...prefill, priceMode: "unit" }} knownItems={knownItems} submitLabel="Add trade" />
              ) : selected ? (
                <>
                  <MatchList trade={selected} ledger={ledger} />
                  <TradeForm
                    key={selected.id}
                    defaults={{
                      id: selected.id,
                      itemName: selected.itemName,
                      type: selected.type,
                      quantity: selected.quantity,
                      price: selected.totalPrice,
                      priceMode: "total",
                      occurredAt: toTctInput(selected.occurredAt) + ":" + new Date(selected.occurredAt).toISOString().slice(17, 19),
                      counterparty: selected.counterparty,
                      note: selected.note,
                    }}
                    knownItems={knownItems}
                    submitLabel="Save changes"
                    footer={<DeleteTradeButton id={selected.id} />}
                  />
                  <p className="text-[12px] text-faint">Saving re-runs matching for {selected.itemName} only.</p>
                </>
              ) : null}
            </aside>
          )}
        </div>
      </main>
    </>
  );
}

function MatchList({ trade, ledger }: { trade: Trade; ledger: Awaited<ReturnType<typeof getLedger>> }) {
  if (trade.type === "sell") {
    const matches = ledger.fifo.matchesBySell[trade.id] ?? [];
    const unmatched = ledger.fifo.unmatchedSells.find((u) => u.sellId === trade.id);
    const total = matches.reduce((s, m) => s + m.profit, 0);
    return (
      <div className="flex flex-col gap-2">
        <span className="text-[12.5px] text-muted">Matched to your oldest buys first</span>
        {matches.map((m) => (
          <div key={m.buyId} className="flex items-center gap-2.5 rounded-xl border border-line px-3 py-2.5">
            <span className="size-2 rounded-full bg-buy" />
            <span className="flex flex-1 flex-col">
              <span className="text-[13px] font-semibold">Bought {formatTct(m.buyAt, "datetime")}</span>
              <span className="num text-[12px] text-muted">
                {m.quantity.toLocaleString("en-US")} × {formatMoney(m.unitPrice)}
              </span>
            </span>
            <span className={cx("num font-semibold", m.profit >= 0 ? "text-profit" : "text-loss")}>{formatMoney(m.profit, { signed: true })}</span>
          </div>
        ))}
        {unmatched && (
          <p className="rounded-xl bg-loss-tint px-3 py-2 text-[12.5px] text-loss">
            {unmatched.quantity.toLocaleString("en-US")} sold with no buy on record — left out of profit.
          </p>
        )}
        <div className="flex justify-between text-[13.5px]">
          <span className="text-muted">Profit on this sale</span>
          <strong className={cx("num font-semibold", total >= 0 ? "text-profit" : "text-loss")}>{formatMoney(total, { signed: true })}</strong>
        </div>
      </div>
    );
  }
  const used = ledger.fifo.flips.filter((f) => f.buyId === trade.id);
  const open = ledger.fifo.openPositions.flatMap((p) => p.lots).find((l) => l.buyId === trade.id);
  return (
    <div className="flex flex-col gap-1.5 rounded-xl bg-inset px-3 py-2.5 text-[13px]">
      <span>
        Sold so far: <strong className="num">{used.reduce((s, f) => s + f.quantity, 0).toLocaleString("en-US")}</strong>
        {used.length > 0 && (
          <>
            {" "}
            for <strong className="num">{formatMoney(used.reduce((s, f) => s + f.profit, 0), { signed: true })}</strong>
          </>
        )}
      </span>
      <span>
        Still held: <strong className="num">{(open?.quantity ?? 0).toLocaleString("en-US")}</strong>
      </span>
    </div>
  );
}
