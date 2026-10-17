import type { SupabaseClient } from "@supabase/supabase-js";

// Low-stock list for the dashboard (005). Runs under the user's session: the
// stock_on_hand view applies the caller's RLS, so only their branches come back.
// "Low" is decided by the view (a minimum is set and on hand <= it, domain.md Q18).

export type LowStockItem = {
  branchId: string;
  branchName: string;
  productName: string;
  unit: string;
  /** Decimal strings or numbers as the API returns them; format with formatQuantity. */
  onHand: string | number;
  minQuantity: string | number | null;
};

type LowRow = {
  branch_id: string;
  product_id: string;
  on_hand: string | number;
  min_quantity: string | number | null;
};

/** Join the low rows with the names of their products and branches. */
export function buildLowStockItems(
  rows: readonly LowRow[],
  products: readonly { id: string; name: string; unit: string }[],
  branches: readonly { id: string; name: string }[],
): LowStockItem[] {
  const productById = new Map(products.map((p) => [p.id, p]));
  const branchById = new Map(branches.map((b) => [b.id, b]));
  return rows.map((r) => ({
    branchId: r.branch_id,
    branchName: branchById.get(r.branch_id)?.name ?? "—",
    productName: productById.get(r.product_id)?.name ?? "—",
    unit: productById.get(r.product_id)?.unit ?? "",
    onHand: r.on_hand,
    minQuantity: r.min_quantity,
  }));
}

/**
 * The `limit` lowest items (least on hand first) and how many are low in total.
 * Returns null when a query fails, so the page can say so instead of showing "nothing low".
 */
export async function fetchLowStock(
  supabase: SupabaseClient,
  branches: readonly { id: string; name: string }[],
  limit: number,
): Promise<{ items: LowStockItem[]; total: number } | null> {
  const { data, count, error } = await supabase
    .from("stock_on_hand")
    .select("branch_id, product_id, on_hand, min_quantity", { count: "exact" })
    .eq("is_low", true)
    .order("on_hand", { ascending: true })
    .range(0, limit - 1);
  if (error) return null;

  const rows = (data ?? []) as LowRow[];
  if (rows.length === 0) return { items: [], total: count ?? 0 };

  const { data: products, error: productError } = await supabase
    .from("products")
    .select("id, name, unit")
    .in(
      "id",
      rows.map((r) => r.product_id),
    );
  if (productError) return null;

  return {
    items: buildLowStockItems(rows, products ?? [], branches),
    total: count ?? rows.length,
  };
}
