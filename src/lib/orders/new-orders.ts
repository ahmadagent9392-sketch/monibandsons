import type { SupabaseClient } from "@supabase/supabase-js";
import { ORDER_STATUSES } from "./order";

// New-order alerts on the staff side (012 D2, P2, P6). "New" means Pending;
// "slips to review" means Pending with a submitted slip. Counted with the
// viewer's own session, so RLS limits them to the orders that person can see.

/** Pending orders the viewer can see, or null when the count could not be read. */
export async function countPendingOrders(supabase: SupabaseClient): Promise<number | null> {
  const { count, error } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");
  return error ? null : (count ?? 0);
}

/** Pending orders whose bank-transfer slip is waiting for review. */
export async function countSlipsToReview(supabase: SupabaseClient): Promise<number | null> {
  const { count, error } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending")
    .eq("payment_proof_status", "submitted");
  return error ? null : (count ?? 0);
}

export type NewOrderCounts = { pending: number; slips: number };

/** Both counts for the dashboard card, or null when either failed. */
export async function fetchNewOrderCounts(supabase: SupabaseClient): Promise<NewOrderCounts | null> {
  const [pending, slips] = await Promise.all([countPendingOrders(supabase), countSlipsToReview(supabase)]);
  return pending === null || slips === null ? null : { pending, slips };
}

export type OrdersDashboard = {
  /** One entry per status, in the order of ORDER_STATUSES (0 when there are none). */
  byStatus: { value: string; label: string; count: number }[];
  pending: number;
  slips: number;
};

/**
 * Everything the dashboard shows about online orders (UI-01 P3): how many orders sit in
 * each status, and how many Pending ones have a slip waiting. Head-count queries run
 * with the viewer's session, so RLS limits them to the orders that person can see.
 * Null when any of them failed.
 */
export async function fetchOrdersDashboard(supabase: SupabaseClient): Promise<OrdersDashboard | null> {
  const [slips, ...counts] = await Promise.all([
    countSlipsToReview(supabase),
    ...ORDER_STATUSES.map(async (status) => {
      const { count, error } = await supabase
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("status", status.value);
      return error ? null : (count ?? 0);
    }),
  ]);
  if (slips === null || counts.some((count) => count === null)) return null;

  const byStatus = ORDER_STATUSES.map((status, i) => ({ value: status.value, label: status.label, count: counts[i] ?? 0 }));
  return { byStatus, pending: byStatus.find((s) => s.value === "pending")?.count ?? 0, slips };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The card's sentence, e.g. "3 Pending orders" / "No new orders". */
export function pendingSummary(pending: number): string {
  return pending === 0 ? "No new orders" : `${plural(pending, "Pending order", "Pending orders")}`;
}

/** The card's second line, or null when no slip is waiting. */
export function slipSummary(slips: number): string | null {
  return slips === 0 ? null : `${plural(slips, "payment slip", "payment slips")} to review`;
}

/** Accessible name of the nav link: "Online orders, 3 new". */
export function ordersNavLabel(label: string, pending: number | null): string {
  return pending && pending > 0 ? `${label}, ${pending} new` : label;
}
