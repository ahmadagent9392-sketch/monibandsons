"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/staff";
import {
  changeOrderStatusSchema,
  readStatusValues,
  statusRefusal,
  toChangeOrderStatusArgs,
  type StatusFormState,
} from "@/lib/orders/order";
import {
  readReviewValues,
  reviewPaymentSchema,
  reviewRefusal,
  toReviewArgs,
  type ReviewFormState,
} from "@/lib/orders/slip";
import { createClient } from "@/lib/supabase/server";

// Status changes (010). The role is checked here before any database call, but
// change_order_status re-checks role, branch and the move itself: this action
// only passes the user's session through. No Drizzle (it would bypass RLS).
export async function changeOrderStatus(_prev: StatusFormState, formData: FormData): Promise<StatusFormState> {
  await requireRole("owner", "branch_manager", "online_staff");

  const parsed = changeOrderStatusSchema.safeParse(readStatusValues(formData));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path[0] === "reason" || issue?.path[0] === "branchId" ? issue.path[0] : undefined;
    return { error: issue?.message ?? "Please check the form.", field };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("change_order_status", toChangeOrderStatusArgs(parsed.data));
  if (error) {
    const productNames = new Map<string, string>();
    if (error.code === "23514" && error.message.startsWith("order:out_of_stock") && error.details) {
      // The short product's name, from the order's own lines (RLS applies).
      const { data } = await supabase
        .from("order_items")
        .select("product_id, product_name")
        .eq("order_id", parsed.data.orderId)
        .eq("product_id", error.details);
      for (const row of data ?? []) productNames.set(row.product_id.toLowerCase(), row.product_name);
    }
    return statusRefusal(error, productNames);
  }

  revalidatePath(`/admin/orders/${parsed.data.orderId}`);
  revalidatePath("/admin/orders");
  return { done: parsed.data.to };
}

// Slip review (011). Only owner and branch_manager; review_payment_proof re-checks
// role, branch, that the slip is the newest and still waiting, and that the order
// is Pending. This action only passes the user's session through. No Drizzle.
export async function reviewPaymentSlip(_prev: ReviewFormState, formData: FormData): Promise<ReviewFormState> {
  await requireRole("owner", "branch_manager");

  const parsed = reviewPaymentSchema.safeParse(readReviewValues(formData));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { error: issue?.message ?? "Please check the form.", field: issue?.path[0] === "reason" ? "reason" : undefined };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("review_payment_proof", toReviewArgs(parsed.data));
  if (error) return reviewRefusal(error);

  revalidatePath(`/admin/orders/${parsed.data.orderId}`);
  revalidatePath("/admin/orders");
  return { done: parsed.data.decision };
}
