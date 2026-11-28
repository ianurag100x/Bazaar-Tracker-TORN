// Env access is lazy (inside functions) so `next build` works without secrets.
//
// Supabase API keys (https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys):
//   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY  sb_publishable_…  browser-safe, replaces the legacy `anon` key
//   SUPABASE_SECRET_KEY                   sb_secret_…       server-only, bypasses RLS, replaces `service_role`
// The legacy JWT keys (NEXT_PUBLIC_SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY) still work as a
// fallback, but Supabase is deprecating them in early 2027.

function need(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing environment variable ${name}. See .env.example and HANDOVER.md → Setup.`);
  return value;
}

export function supabaseUrl(): string {
  return need("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);
}

/** Publishable (sb_publishable_…) key, falling back to the legacy anon key. */
export function supabasePublicKey(): string {
  return need(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

/** Secret (sb_secret_…) key, falling back to the legacy service_role key. Server-only. */
export function supabaseServiceKey(): string {
  return need("SUPABASE_SECRET_KEY", process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY));
}

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
}
