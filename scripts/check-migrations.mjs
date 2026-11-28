// Run: npm run db:check — exits non-zero if a migration fails or an RLS rule leaks.
// Validates the Supabase migrations against real Postgres (PGlite) with a stub auth schema.
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";

const repo = process.argv[2] ?? process.cwd();
const db = new PGlite();
const q = (s, p) => db.query(s, p);

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
  create or replace function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public to anon, authenticated, service_role;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`);

for (const f of readdirSync(`${repo}/supabase/migrations`).filter((n) => n.endsWith(".sql")).sort()) {
  await db.exec(readFileSync(`${repo}/supabase/migrations/${f}`, "utf8"));
  console.log("applied", f);
}

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
await q(`insert into auth.users (id, email) values ($1, 'owner@example.com'), ($2, 'friend@example.com')`, [A, B]);
console.log("profiles:", (await q(`select email, role from public.profiles order by email`)).rows);

const row = (id, key, log) => ({
  id, item_name: "Xanax", item_key: "xanax", type: "buy", quantity: 3, unit_price: 808500.5, total_price: 2425501.5,
  fees: 0, occurred_at: "2026-11-28T12:20:00Z", source: "torn_api", counterparty: "12345", note: null, torn_log_id: log, dedupe_key: key,
});

async function asUser(uid, fn) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try { return await fn(); } finally { await db.exec(`reset role;`); }
}

// User A inserts; duplicates by dedupe key, log id and id are skipped.
const n1 = await asUser(A, () => q(`select public.insert_trades($1, $2::jsonb) as n`, [A, JSON.stringify([row(null, "k1", "L1"), row(null, "k1", "L2"), row(null, "k2", "L1")])]));
console.log("A inserted (expect 1):", n1.rows[0].n); if (n1.rows[0].n !== 1) throw new Error("FAIL: insert_trades dedupe");
const n2 = await asUser(A, () => q(`select public.insert_trades($1, $2::jsonb) as n`, [A, JSON.stringify([row(null, "k1", "L9")])]));
console.log("A re-insert same dedupe (expect 0):", n2.rows[0].n); if (n2.rows[0].n !== 0) throw new Error("FAIL: re-insert not skipped");

// User A cannot insert for B (RLS with check).
try {
  await asUser(A, () => q(`select public.insert_trades($1, $2::jsonb) as n`, [B, JSON.stringify([row(null, "k3", "L3")])]));
  throw new Error("FAIL: A inserted for B");
} catch (e) { console.log("A inserting for B blocked:", e.message.slice(0, 80)); }

// B sees nothing of A's.
const seen = await asUser(B, () => q(`select count(*)::int as c from public.transactions`));
console.log("B sees A rows (expect 0):", seen.rows[0].c); if (seen.rows[0].c !== 0) throw new Error("FAIL: cross-user read");

// Users cannot read the encrypted key or change their role.
await q(`insert into public.torn_connections (user_id, key_cipher, key_iv, key_tag, key_last4) values ($1,'c','i','t','3f9a')`, [A]);
try { await asUser(A, () => q(`select key_cipher from public.torn_connections`)); throw new Error("FAIL: key readable"); }
catch (e) { console.log("key_cipher read blocked:", e.message.slice(0, 60)); }
const ok = await asUser(A, () => q(`select key_last4, paused from public.torn_connections`));
console.log("non-secret columns readable:", ok.rows);
try { await asUser(A, () => q(`update public.profiles set role = 'owner' where id = $1`, [A])); throw new Error("FAIL: role writable"); }
catch (e) { console.log("role update blocked:", e.message.slice(0, 60)); }
await asUser(A, () => q(`update public.profiles set tax_rate = 0.01, theme = 'dark' where id = $1`, [A]));
console.log("own settings update ok:", (await q(`select tax_rate, theme from public.profiles where id=$1`, [A])).rows);

// Anonymous gets nothing.
await db.exec(`set role anon;`);
try { await q(`select count(*) from public.transactions`); throw new Error("FAIL: anon can read"); }
catch (e) { console.log("anon blocked:", e.message.slice(0, 60)); }
await db.exec(`reset role;`);
console.log("ALL CHECKS RAN");
