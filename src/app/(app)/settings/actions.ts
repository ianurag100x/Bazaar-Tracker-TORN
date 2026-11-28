"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { siteUrl } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { firstIssue, formObject, settingsSchema, type ActionState } from "@/lib/validation";

export async function saveSettings(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = settingsSchema.safeParse(formObject(fd));
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ display_name: v.displayName, torn_name: v.tornName, tax_rate: v.taxRate, monthly_goal: v.monthlyGoal })
    .eq("id", user.id);
  if (error) return { ok: false, message: `Couldn't save: ${error.message}` };
  revalidatePath("/", "layout");
  return { ok: true, message: "Settings saved." };
}

const inviteSchema = z.object({ email: z.email("Enter a valid email address.") });

/** Owner-only: sends a Supabase invite email. The new account gets its own private ledger. */
export async function inviteFriend(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = inviteSchema.safeParse({ email: String(fd.get("email") ?? "").trim() });
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const supabase = await createClient();
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (me?.role !== "owner") return { ok: false, message: "Only the owner can invite people." };

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.inviteUserByEmail(parsed.data.email, {
    redirectTo: `${siteUrl()}/`,
    data: { invited_by: user.id },
  });
  if (error) {
    if (/already been registered|already exists/i.test(error.message)) return { ok: false, message: "That email already has an account." };
    return { ok: false, message: `Couldn't send the invite: ${error.message}` };
  }
  revalidatePath("/settings");
  return { ok: true, message: `Invite sent to ${parsed.data.email}.` };
}
