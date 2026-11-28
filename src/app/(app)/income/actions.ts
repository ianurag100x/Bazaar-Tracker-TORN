"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { firstIssue, formObject, incomeFormSchema, uuidSchema, type ActionState } from "@/lib/validation";

export async function addIncome(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = incomeFormSchema.safeParse(formObject(fd));
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.from("income").insert({
    user_id: user.id,
    amount: v.amount,
    source: v.source,
    category_id: v.categoryId,
    note: v.note,
    occurred_at: v.occurredAt,
  });
  if (error) return { ok: false, message: `Couldn't add: ${error.message}` };
  revalidatePath("/income");
  return { ok: true, message: `Added ${v.amount.toLocaleString("en-US")} from ${v.source}.` };
}

export async function deleteIncome(fd: FormData): Promise<void> {
  await requireUser();
  const id = uuidSchema.safeParse(fd.get("id"));
  if (!id.success) return;
  const supabase = await createClient();
  await supabase.from("income").delete().eq("id", id.data);
  revalidatePath("/income");
}

const categorySchema = z.object({
  name: z.string().trim().min(1, "Name the category").max(40),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a colour"),
});

export async function addCategory(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const parsed = categorySchema.safeParse(formObject(fd));
  if (!parsed.success) return { ok: false, message: firstIssue(parsed.error) };
  const supabase = await createClient();
  const { error } = await supabase.from("income_categories").insert({ user_id: user.id, ...parsed.data });
  if (error) return { ok: false, message: `Couldn't add: ${error.message}` };
  revalidatePath("/income");
  return { ok: true, message: "Category added." };
}

/** Entries in a deleted category become Uncategorized (FK on delete set null). */
export async function deleteCategory(fd: FormData): Promise<void> {
  await requireUser();
  const id = uuidSchema.safeParse(fd.get("id"));
  if (!id.success) return;
  const supabase = await createClient();
  await supabase.from("income_categories").delete().eq("id", id.data);
  revalidatePath("/income");
}
