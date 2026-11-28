import { afterEach, describe, expect, it } from "vitest";
import { supabasePublicKey, supabaseServiceKey } from "./env";

const KEYS = ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY"] as const;
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("Supabase key env vars", () => {
  it("prefers the new publishable key and falls back to the legacy anon key", () => {
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_new";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "eyJ.legacy";
    expect(supabasePublicKey()).toBe("sb_publishable_new");
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    expect(supabasePublicKey()).toBe("eyJ.legacy");
  });

  it("prefers the new secret key and falls back to the legacy service_role key", () => {
    process.env.SUPABASE_SECRET_KEY = "sb_secret_new";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "eyJ.legacy";
    expect(supabaseServiceKey()).toBe("sb_secret_new");
    delete process.env.SUPABASE_SECRET_KEY;
    expect(supabaseServiceKey()).toBe("eyJ.legacy");
  });

  it("names the new variable when nothing is set", () => {
    for (const k of KEYS) delete process.env[k];
    expect(() => supabasePublicKey()).toThrow("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
    expect(() => supabaseServiceKey()).toThrow("SUPABASE_SECRET_KEY");
  });
});
