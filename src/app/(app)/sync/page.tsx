import Link from "next/link";
import { Refresh } from "@/components/icons";
import { Hero } from "@/components/shell/Hero";
import { btn, Card, CardHeader, cx } from "@/components/ui";
import { getLedger } from "@/lib/data/ledger";
import { formatAgo, formatTct } from "@/lib/domain/format";
import { createClient } from "@/lib/supabase/server";
import { removeTornKey, resolveReview, setSyncOptions, syncNow } from "./actions";
import { KeyForm, LegacyImport, PasteImport } from "./SyncForms";

const RUN_STYLE = { ok: "bg-ok-tint text-ok-ink", warning: "bg-sell-tint text-sell-ink", error: "bg-loss-tint text-loss" } as const;

export default async function SyncPage() {
  const { connection, profile } = await getLedger();
  const supabase = await createClient();
  const [{ data: runs }, { data: review }] = await Promise.all([
    supabase.from("sync_runs").select("*").order("started_at", { ascending: false }).limit(8),
    supabase.from("sync_review").select("*").is("resolved_at", null).order("created_at", { ascending: false }).limit(50),
  ]);
  const last = runs?.[0];

  return (
    <>
      <Hero active="sync" title="Import & sync" subtitle="Trades arrive from the Torn API by themselves. Paste a log or import your old tracker when you need to." />
      <main className="flex flex-col gap-3.5 px-6 pb-7 pt-[22px]">
        <div className="flex flex-wrap items-stretch gap-3.5">
          <Card label="Torn API connection" className="flex-[1_1_440px] gap-4">
            <div className="flex items-center justify-between gap-2.5">
              <h2 className="text-[20px] font-medium tracking-tight">Torn API</h2>
              {connection ? (
                <span
                  className={cx(
                    "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12.5px] font-semibold",
                    connection.paused ? "bg-inset text-muted" : connection.status === "ok" ? "bg-ok-tint text-ok-ink" : "bg-loss-tint text-loss",
                  )}
                >
                  <span className={cx("size-[7px] rounded-full", connection.paused ? "bg-faint" : connection.status === "ok" ? "bg-profit" : "bg-loss")} />
                  {connection.paused ? "Paused" : connection.status === "ok" ? "Connected" : "Needs attention"}
                </span>
              ) : (
                <span className="rounded-full bg-inset px-2.5 py-1 text-[12.5px] text-muted">Not connected</span>
              )}
            </div>

            {!connection ? (
              <>
                <p className="text-[13.5px] leading-relaxed text-muted">
                  Add a <strong className="text-text">Full access</strong> API key. Torn only shares your trade logs with Full access keys. We only read your
                  bazaar and item-market trade logs, your name, and item prices. The key is encrypted and never shown again.
                </p>
                <KeyForm replacing={false} />
              </>
            ) : (
              <>
                {connection.lastError && <p className="rounded-[14px] bg-loss-tint px-3.5 py-3 text-[13px] text-loss">{connection.lastError}</p>}
                <div className="grid grid-cols-3 gap-2.5">
                  <Stat label="Last sync" value={formatAgo(connection.lastSyncedAt)} />
                  <Stat label="New trades" value={String(last?.new_trades ?? 0)} highlight />
                  <Stat label="Already stored" value={String(last?.duplicates ?? 0)} />
                </div>
                <div className="flex flex-col gap-1 text-[13px] text-muted">
                  <span>
                    Key ending <span className="num font-semibold text-text">…{connection.keyLast4}</span>
                    {profile.torn_name && (
                      <>
                        {" "}
                        · connected as <strong className="text-text">{profile.torn_name}</strong>
                      </>
                    )}
                  </span>
                </div>
                <div className="flex flex-wrap items-end gap-2.5">
                  <form action={setSyncOptions} className="flex flex-wrap items-end gap-2.5">
                    <label className="flex flex-col gap-1.5 text-[12.5px] text-muted">
                      Sync every
                      <select name="interval" defaultValue={String(connection.intervalMinutes)} className="h-[42px] rounded-xl border border-line-strong bg-inset px-3 text-[14px] text-text">
                        <option value="5">5 minutes</option>
                        <option value="15">15 minutes</option>
                        <option value="30">30 minutes</option>
                        <option value="60">Hour</option>
                      </select>
                    </label>
                    <input type="hidden" name="paused" value={connection.paused ? "true" : "false"} />
                    <button type="submit" className={btn("outline")}>
                      Save
                    </button>
                  </form>
                  <form action={syncNow}>
                    <button type="submit" className={btn("primary")}>
                      <Refresh className="size-[15px]" /> Sync now
                    </button>
                  </form>
                  <form action={setSyncOptions}>
                    <input type="hidden" name="interval" value={connection.intervalMinutes} />
                    <input type="hidden" name="paused" value={connection.paused ? "false" : "true"} />
                    <button type="submit" className={btn("outline")}>
                      {connection.paused ? "Resume" : "Pause"}
                    </button>
                  </form>
                </div>
                <details className="rounded-[14px] bg-inset px-3.5 py-3">
                  <summary className="cursor-pointer text-[13px] font-medium">Replace or remove the key</summary>
                  <div className="mt-3 flex flex-col gap-3">
                    <KeyForm replacing />
                    <form action={removeTornKey}>
                      <button type="submit" className={btn("danger", "sm")}>
                        Remove key and stop syncing
                      </button>
                    </form>
                  </div>
                </details>
                <p className="text-[12.5px] leading-normal text-muted">The key is stored encrypted and used only by the sync job. You never enter your Torn password here.</p>
              </>
            )}
          </Card>

          <Card label="Sync activity" className="flex-[1_1_440px] gap-1">
            <CardHeader title="Activity" right={<span className="text-[13px] text-muted">Times in TCT</span>} />
            {(runs ?? []).length === 0 && <p className="py-4 text-[13px] text-muted">No syncs yet.</p>}
            {(runs ?? []).map((r) => (
              <div key={r.id} className="flex items-start gap-3 border-t border-line py-2.5">
                <span className={cx("mt-0.5 flex size-[34px] shrink-0 items-center justify-center rounded-full text-[13px] font-bold", RUN_STYLE[r.status])}>
                  {r.status === "error" ? "!" : r.new_trades}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-semibold">{r.status === "error" ? "Sync failed" : r.new_trades ? `${r.new_trades} new trade${r.new_trades === 1 ? "" : "s"}` : "No new trades"}</span>
                  <span className="text-[12.5px] text-muted">{r.message}</span>
                </div>
                <span className="num shrink-0 text-[12.5px] text-faint">{formatTct(r.started_at, "datetime")}</span>
              </div>
            ))}
          </Card>
        </div>

        <Card label="Paste a trade log">
          <CardHeader title="Paste a trade log" subtitle="Lines already synced from the API are recognised and skipped." />
          <PasteImport />
        </Card>

        <Card label="Import old tracker backup">
          <CardHeader title="Import from the old tracker" subtitle="In the old app: Settings → Export JSON backup. Re-importing the same file never creates duplicates." />
          <LegacyImport />
        </Card>

        {(review ?? []).length > 0 && (
          <section id="review" aria-label="Log entries to review" className="flex flex-col gap-3 rounded-[22px] border border-card-border bg-card p-5">
            <CardHeader
              title={`${review!.length} log ${review!.length === 1 ? "entry" : "entries"} couldn't be read`}
              subtitle="Torn's log format for these didn't match what we expect. Add the trade by hand if it matters, then mark it done."
            />
            {review!.map((r) => {
              const raw = r.raw as { details?: { title?: string }; timestamp?: number; data?: unknown };
              return (
                <div key={r.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-inset px-3.5 py-3">
                  <div className="flex min-w-[220px] flex-1 flex-col gap-0.5">
                    <span className="font-semibold">
                      {raw.details?.title ?? "Log entry"} · {r.reason}
                    </span>
                    <code className="truncate text-[12px] text-muted">{JSON.stringify(raw.data ?? raw).slice(0, 160)}</code>
                  </div>
                  <span className="num text-[12px] text-faint">{raw.timestamp ? formatTct(new Date(raw.timestamp * 1000), "datetime") : formatTct(r.created_at, "datetime")}</span>
                  <Link href="/trades?add=1" className={btn("outline", "sm")}>
                    Add by hand
                  </Link>
                  <form action={resolveReview}>
                    <input type="hidden" name="id" value={r.id} />
                    <button type="submit" className={btn("ghost", "sm")}>
                      Mark done
                    </button>
                  </form>
                </div>
              );
            })}
          </section>
        )}
      </main>
    </>
  );
}

function Stat({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={cx("flex flex-col gap-1.5 rounded-2xl px-3.5 py-3", highlight ? "bg-accent text-accent-ink" : "bg-inset")}>
      <span className={cx("text-[12px]", highlight ? "opacity-80" : "text-muted")}>{label}</span>
      <span className="text-[20px] tracking-tight">{value}</span>
    </div>
  );
}
