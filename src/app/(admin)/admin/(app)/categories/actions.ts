"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth/staff";
import {
  categoryActiveSchema,
  categoryInputSchema,
  categoryUpdateSchema,
  type CatalogFormState,
} from "@/lib/catalog/schema";
import { createClient } from "@/lib/supabase/server";

const LIST_PATH = "/admin/categories";
const UNIQUE_VIOLATION = "23505";

// Every action re-checks the role itself: the UI hiding a button is not enough.
// Writes go through the user's session client, so RLS is a second line of defence.

function writeFailure(error: { code?: string; message: string }): CatalogFormState {
  if (error.code === UNIQUE_VIOLATION) {
    return { fieldErrors: { name: ["A category with this name, or a very similar one, already exists."] } };
  }
  return { error: "Could not save the category. Please try again." };
}

export async function createCategory(
  _prev: CatalogFormState,
  formData: FormData,
): Promise<CatalogFormState> {
  await requireRole("owner");

  const parsed = categoryInputSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  const supabase = await createClient();
  const { error } = await supabase.from("categories").insert(parsed.data);
  if (error) return writeFailure(error);

  revalidatePath(LIST_PATH);
  redirect(LIST_PATH);
}

export async function updateCategory(
  _prev: CatalogFormState,
  formData: FormData,
): Promise<CatalogFormState> {
  await requireRole("owner");

  const parsed = categoryUpdateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  const { id, ...values } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("categories")
    .update(values)
    .eq("id", id)
    .select("id");
  if (error) return writeFailure(error);
  if (!data || data.length === 0) return { error: "Category not found." };

  revalidatePath(LIST_PATH);
  redirect(LIST_PATH);
}

export async function setCategoryActive(formData: FormData): Promise<void> {
  await requireRole("owner");

  const parsed = categoryActiveSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) throw new Error("Invalid request.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("categories")
    .update({ is_active: parsed.data.active })
    .eq("id", parsed.data.id)
    .select("id");
  if (error || !data || data.length === 0) {
    throw new Error("Could not update the category.");
  }

  revalidatePath(LIST_PATH);
}
