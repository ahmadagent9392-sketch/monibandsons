"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/staff";
import {
  adjustInputSchema,
  receiveInputSchema,
  thresholdClearSchema,
  thresholdInputSchema,
  type StockFormState,
} from "@/lib/stock/schema";
import { createClient } from "@/lib/supabase/server";

const STOCK_PATH = "/admin/stock";
const INSUFFICIENT_PRIVILEGE = "42501";
// Raised by the record_* functions for bad input and for "would go below zero".
// Their messages are written for people, so they are safe to show.
const CHECK_VIOLATION = "23514";

// Every action re-checks the role itself: the UI hiding a button is not enough.
// Writes go through the record_* functions, which check the role again and are
// the only way to add a stock movement.

function rpcFailure(error: { code?: string; message: string }): StockFormState {
  if (error.code === INSUFFICIENT_PRIVILEGE) {
    return { error: "You are not allowed to change stock at this branch." };
  }
  if (error.code === CHECK_VIOLATION) return { error: error.message };
  return { error: "Could not save. Please try again." };
}

function fieldErrorsOf(issues: { path: PropertyKey[]; message: string }[]) {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "form");
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return fieldErrors;
}

/** Rows of the receive form: repeated `productId` / `quantity` fields; blank rows are skipped. */
function readLines(formData: FormData) {
  const productIds = formData.getAll("productId").map(String);
  const quantities = formData.getAll("quantity").map(String);
  return productIds
    .map((productId, i) => ({ productId, quantity: quantities[i] ?? "" }))
    .filter((line) => line.productId.trim() !== "" || line.quantity.trim() !== "");
}

export async function receiveStock(
  _prev: StockFormState,
  formData: FormData,
): Promise<StockFormState> {
  await requireRole("owner", "branch_manager");

  const parsed = receiveInputSchema.safeParse({
    branchId: formData.get("branchId"),
    reference: formData.get("reference") ?? undefined,
    lines: readLines(formData),
  });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error.issues) };

  const { branchId, reference, lines } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_purchase", {
    p_branch_id: branchId,
    p_lines: lines.map((l) => ({ product_id: l.productId, quantity: l.quantity })),
    p_reference: reference,
  });
  if (error) return rpcFailure(error);

  revalidatePath(STOCK_PATH);
  redirect(`${STOCK_PATH}?branch=${branchId}`);
}

// A positive quantity adds stock, a negative one removes it. The reason is
// required and the function writes the audit_log row itself.
export async function adjustStock(
  _prev: StockFormState,
  formData: FormData,
): Promise<StockFormState> {
  await requireRole("owner", "branch_manager");

  const parsed = adjustInputSchema.safeParse({
    branchId: formData.get("branchId"),
    productId: formData.get("productId"),
    quantity: formData.get("quantity"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error.issues) };

  const { branchId, productId, quantity, reason } = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_adjustment", {
    p_branch_id: branchId,
    p_product_id: productId,
    p_quantity: quantity,
    p_reason: reason,
  });
  if (error) return rpcFailure(error);

  revalidatePath(STOCK_PATH);
  redirect(`${STOCK_PATH}?branch=${branchId}`);
}

// Low-stock minimum per product per branch. Written straight to the table under
// the user's session: RLS lets only the owner and the branch's manager through.
export async function setThreshold(
  _prev: StockFormState,
  formData: FormData,
): Promise<StockFormState> {
  const staff = await requireRole("owner", "branch_manager");

  const parsed = thresholdInputSchema.safeParse({
    branchId: formData.get("branchId"),
    productId: formData.get("productId"),
    minQuantity: formData.get("minQuantity"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error.issues) };

  const { branchId, productId, minQuantity } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_thresholds")
    .upsert(
      {
        branch_id: branchId,
        product_id: productId,
        min_quantity: minQuantity,
        updated_by: staff.userId,
      },
      { onConflict: "branch_id,product_id" },
    )
    .select("branch_id");
  if (error) return rpcFailure(error);
  if (!data || data.length === 0) return { error: "Could not save. Please try again." };

  revalidatePath(STOCK_PATH);
  revalidatePath(`${STOCK_PATH}/thresholds`);
  return {};
}

export async function clearThreshold(formData: FormData): Promise<void> {
  await requireRole("owner", "branch_manager");

  const parsed = thresholdClearSchema.safeParse({
    branchId: formData.get("branchId"),
    productId: formData.get("productId"),
  });
  if (!parsed.success) throw new Error("Invalid request.");

  const supabase = await createClient();
  const { error } = await supabase
    .from("stock_thresholds")
    .delete()
    .eq("branch_id", parsed.data.branchId)
    .eq("product_id", parsed.data.productId)
    .select("branch_id");
  if (error) throw new Error("Could not clear the minimum.");

  revalidatePath(STOCK_PATH);
  revalidatePath(`${STOCK_PATH}/thresholds`);
}
