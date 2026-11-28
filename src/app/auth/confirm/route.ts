import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

const TYPES: EmailOtpType[] = ["invite", "magiclink", "email", "signup", "recovery", "email_change"];

/**
 * Token-hash verification. Point the Supabase "Invite user" and "Magic link" email templates at
 *   {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite   (or type=email)
 * so links work across devices (no PKCE verifier needed).
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  if (tokenHash && type && TYPES.includes(type)) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return NextResponse.redirect(`${origin}/`);
  }
  return NextResponse.redirect(`${origin}/sign-in?error=link`);
}
