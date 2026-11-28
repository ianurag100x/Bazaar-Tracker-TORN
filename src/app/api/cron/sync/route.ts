import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSyncDue } from "@/lib/torn/logCursor";
import { syncUser } from "@/lib/torn/sync";

export const maxDuration = 60;
const BUDGET_MS = 50_000;

function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  const header = request.headers.get("authorization") ?? "";
  if (!secret) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Called every 15 minutes by Supabase pg_cron (supabase/optional/schedule_sync.sql) or Vercel Cron.
 * Syncs every connection that is due, oldest first, until the time budget runs out.
 */
async function handle(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const started = Date.now();
  const admin = createAdminClient();
  const { data: conns, error } = await admin
    .from("torn_connections")
    .select("user_id, sync_interval_minutes, last_synced_at")
    .eq("paused", false)
    .order("last_synced_at", { ascending: true, nullsFirst: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const due = (conns ?? []).filter((c) => isSyncDue({ paused: false, lastSyncedAt: c.last_synced_at, intervalMinutes: c.sync_interval_minutes }, Date.now()));
  const results: { user: string; status: string; newTrades: number }[] = [];
  for (const c of due) {
    if (Date.now() - started > BUDGET_MS) break;
    const r = await syncUser(c.user_id, admin);
    results.push({ user: c.user_id.slice(0, 8), status: r.status, newTrades: r.newTrades });
  }
  return NextResponse.json({ due: due.length, synced: results.length, results });
}

export const GET = handle;
export const POST = handle;
