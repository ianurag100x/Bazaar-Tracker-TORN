import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseServiceKey, supabaseUrl } from "@/lib/env";
import type { Database } from "./types";

/**
 * Service-role client: bypasses RLS. Only for the sync job, invites, the item catalog and
 * reading encrypted Torn keys. Never import this into a Client Component.
 */
export function createAdminClient() {
  return createClient<Database>(supabaseUrl(), supabaseServiceKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export type AdminClient = ReturnType<typeof createAdminClient>;
