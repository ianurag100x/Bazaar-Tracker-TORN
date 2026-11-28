"use server";

import { z } from "zod";
import { siteUrl } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export type SignInState = { status: "idle" | "sent" | "error"; message: string };

const emailSchema = z.email("Enter a valid email address.");

/**
 * Sends a magic link. Sign-ups are off (invite-only), so unknown emails get the same
 * response as known ones — no account enumeration.
 */
export async function sendMagicLink(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = emailSchema.safeParse(String(formData.get("email") ?? "").trim());
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message ?? "Enter a valid email address." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data,
    options: { shouldCreateUser: false, emailRedirectTo: `${siteUrl()}/auth/callback` },
  });

  if (error && /rate limit|too many/i.test(error.message)) {
    return { status: "error", message: "Too many sign-in emails. Wait a minute and try again." };
  }
  return {
    status: "sent",
    message: `If ${parsed.data} has an account, a sign-in link is on its way. Not invited yet? Ask the owner to invite this email.`,
  };
}
