import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllPages } from "./fetch-all";

// Stock on hand and low-stock reports (005). Quantities only, no money value (D4).
// Read through the stock_on_hand view under the user's session, so RLS limits the
// rows to their branches. "Low" is decided by the view (domain.md Q18).

export type StockRow = {
  branchId: string;
  branchName: string;
  productId: string;
  productName: string;
  unit: string;
  /** Decimal strings or numbers as the API returns them; format with formatQuantity. */
  onHand: string | number;
  minQuantity: string | number | null;
  isLow: boolean;
};

type ViewRow = {
  branch_id: string;
  product_id: string;
  on_hand: string | number;
  min_quantity: string | number | null;
  is_low: boolean;
};

/** Join the view rows with product and branch names; sorted by branch, then product. */
export function buildStockRows(
  rows: readonly ViewRow[],
  products: readonly { id: string; name: string; unit: string }[],
  branches: readonly { id: string; name: string }[],
): StockRow[] {
  const productById = new Map(products.map((p) => [p.id, p]));
  const branchById = new Map(branches.map((b) => [b.id, b]));
  return rows
    .map((r) => ({
      branchId: r.branch_id,
      branchName: branchById.get(r.branch_id)?.name ?? "—",
      productId: r.product_id,
      productName: productById.get(r.product_id)?.name ?? "—",
      unit: productById.get(r.product_id)?.unit ?? "",
      onHand: r.on_hand,
      minQuantity: r.min_quantity,
      isLow: r.is_low,
    }))
    .sort(
      (a, b) =>
        a.branchName.localeCompare(b.branchName) ||
        a.productName.localeCompare(b.productName) ||
        a.productId.localeCompare(b.productId),
    );
}

/**
 * Every stock row for the user's branches, or for one branch, optionally only the
 * low ones. Returns null if a query fails, so a page can say so instead of showing
 * an empty report. Paged, because branches x products can pass the 1000-row API cap.
 */
export async function fetchStockRows(
  supabase: SupabaseClient,
  branches: readonly { id: string; name: string }[],
  options: { branchId?: string | null; lowOnly?: boolean } = {},
): Promise<StockRow[] | null> {
  const view = await fetchAllPages<ViewRow>((from, to) => {
    let query = supabase
      .from("stock_on_hand")
      .select("branch_id, product_id, on_hand, min_quantity, is_low")
      .order("branch_id")
      .order("product_id");
    if (options.branchId) query = query.eq("branch_id", options.branchId);
    if (options.lowOnly) query = query.eq("is_low", true);
    return query.range(from, to);
  });
  if (!view) return null;
  if (view.length === 0) return [];

  // Product names for the whole catalogue: an `in (ids)` filter with thousands of
  // ids would overflow the URL, and every active staff member may read products.
  const products = await fetchAllPages<{ id: string; name: string; unit: string }>((from, to) =>
    supabase.from("products").select("id, name, unit").order("id").range(from, to),
  );
  if (!products) return null;

  return buildStockRows(view, products, branches);
}
