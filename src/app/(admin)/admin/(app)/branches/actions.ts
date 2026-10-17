"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth/staff";
import {
  branchActiveSchema,
  branchInputSchema,
  branchUpdateSchema,
  type BranchFormState,
} from "@/lib/branches/schema";
import { createClient } from "@/lib/supabase/server";

const LIST_PATH = "/admin/branches";
const UNIQUE_VIOLATION = "23505";

// Every action re-checks the role itself: the UI hiding a button is not enough.
// Writes go through the user's session client, so RLS is a second line of defence.

function writeFailure(error: { code?: string; message: string }): BranchFormState {
  if (error.code === UNIQUE_VIOLATION) {
    if (error.message.includes("branches_code_unique")) {
      return { fieldErrors: { code: ["A branch with this code already exists."] } };
    }
    return { fieldErrors: { name: ["A branch with this name already exists."] } };
  }
  return { error: "Could not save the branch. Please try again." };
}

export async function createBranch(
  _prev: BranchFormState,
  formData: FormData,
): Promise<BranchFormState> {
  await requireRole("owner");

  const parsed = branchInputSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  const supabase = await createClient();
  const { error } = await supabase.from("branches").insert(parsed.data);
  if (error) return writeFailure(error);

  revalidatePath(LIST_PATH);
  redirect(LIST_PATH);
}

export async function updateBranch(
  _prev: BranchFormState,
  formData: FormData,
): Promise<BranchFormState> {
  await requireRole("owner");

  const parsed = branchUpdateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };

  const { id, ...values } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("branches")
    .update(values)
    .eq("id", id)
    .select("id");
  if (error) return writeFailure(error);
  if (!data || data.length === 0) return { error: "Branch not found." };

  revalidatePath(LIST_PATH);
  redirect(LIST_PATH);
}

export async function setBranchActive(formData: FormData): Promise<void> {
  await requireRole("owner");

  const parsed = branchActiveSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) throw new Error("Invalid request.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("branches")
    .update({ is_active: parsed.data.active })
    .eq("id", parsed.data.id)
    .select("id");
  if (error || !data || data.length === 0) {
    throw new Error("Could not update the branch.");
  }

  revalidatePath(LIST_PATH);
}
