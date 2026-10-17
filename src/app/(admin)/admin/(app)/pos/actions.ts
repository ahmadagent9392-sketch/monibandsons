"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canGiveDiscount } from "@/lib/auth/permissions";
import { requireRole } from "@/lib/auth/staff";
import { saleInputSchema, toCreateInvoiceArgs, type SaleFormState } from "@/lib/sales/schema";
import { createClient } from "@/lib/supabase/server";

const POS_PATH = "/admin/pos";
const INSUFFICIENT_PRIVILEGE = "42501";
// Raised by create_invoice for bad input, "would go below zero", a godown, cash
// below the total, a discount above the subtotal. Its messages are written for
// people, so they are safe to show.
const CHECK_VIOLATION = "23514";

// Every action re-checks the role itself: the UI hiding a box is not enough.
// The sale is written by create_invoice, which checks the role again, reads
// prices from the database and is the only way to add an invoice.

function rpcFailure(error: { code?: string; message: string }): SaleFormState {
  if (error.code === INSUFFICIENT_PRIVILEGE) {
    return { error: "You are not allowed to make this sale at this branch." };
  }
  if (error.code === CHECK_VIOLATION) return { error: error.message };
  return { error: "Could not save the sale. Please try again." };
}

function fieldErrorsOf(issues: { path: PropertyKey[]; message: string }[]) {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "form");
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return fieldErrors;
}

/** Rows of the sale form: repeated `productId` / `quantity` fields; blank rows are skipped. */
function readLines(formData: FormData) {
  const productIds = formData.getAll("productId").map(String);
  const quantities = formData.getAll("quantity").map(String);
  return productIds
    .map((productId, i) => ({ productId, quantity: quantities[i] ?? "" }))
    .filter((line) => line.productId.trim() !== "" || line.quantity.trim() !== "");
}

const text = (formData: FormData, name: string) => formData.get(name)?.toString() ?? undefined;

export async function createSale(
  _prev: SaleFormState,
  formData: FormData,
): Promise<SaleFormState> {
  const staff = await requireRole("owner", "branch_manager", "cashier");

  const parsed = saleInputSchema.safeParse({
    branchId: formData.get("branchId"),
    lines: readLines(formData),
    discount: text(formData, "discount"),
    cashReceived: text(formData, "cashReceived") ?? "",
    customerName: text(formData, "customerName"),
    customerPhone: text(formData, "customerPhone"),
  });
  if (!parsed.success) return { fieldErrors: fieldErrorsOf(parsed.error.issues) };

  // 004 D1: only a branch_manager or the owner may discount. create_invoice
  // refuses it too; this gives a clear message before any call is made.
  if (parsed.data.discount > 0 && !canGiveDiscount(staff.role)) {
    return { fieldErrors: { discount: ["Only a manager or the owner can give a discount."] } };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_invoice", toCreateInvoiceArgs(parsed.data));
  if (error) return rpcFailure(error);

  const invoice = Array.isArray(data) ? data[0] : data;
  if (!invoice?.invoice_id) return { error: "Could not save the sale. Please try again." };

  revalidatePath(POS_PATH);
  revalidatePath("/admin/stock");
  redirect(`${POS_PATH}/invoices/${invoice.invoice_id}`);
}
