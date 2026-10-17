import type { SupabaseClient } from "@supabase/supabase-js";

// Sales figures for the dashboard and the reports (005). The numbers come from the
// sales_summary database function, which runs under the caller's session, so RLS
// has already limited the rows to the branches the user may see. The helpers here
// only reshape rows; they never add or recompute money.

export type SalesGrain = "day" | "month" | "total";

export type SalesRow = {
  /** First day of the day/month ("YYYY-MM-DD"), or the range start for "total". */
  period: string;
  branchId: string;
  invoiceCount: number;
  subtotalPaisa: number;
  discountPaisa: number;
  totalPaisa: number;
};

/** The shape PostgREST returns for sales_summary. */
export type SalesSummaryRow = {
  period: string;
  branch_id: string;
  invoice_count: number;
  subtotal_paisa: number;
  discount_paisa: number;
  total_paisa: number;
};

export function mapSalesRows(rows: readonly SalesSummaryRow[]): SalesRow[] {
  return rows.map((r) => ({
    period: r.period,
    branchId: r.branch_id,
    invoiceCount: r.invoice_count,
    subtotalPaisa: r.subtotal_paisa,
    discountPaisa: r.discount_paisa,
    totalPaisa: r.total_paisa,
  }));
}

/** Call sales_summary. Returns null when the call fails, so a page can show an error. */
export async function fetchSalesSummary(
  supabase: SupabaseClient,
  args: { from: string; to: string; grain: SalesGrain; branchId?: string | null },
): Promise<SalesRow[] | null> {
  const { data, error } = await supabase.rpc("sales_summary", {
    p_from: args.from,
    p_to: args.to,
    p_grain: args.grain,
    p_branch_id: args.branchId ?? null,
  });
  if (error) return null;
  return mapSalesRows((data ?? []) as SalesSummaryRow[]);
}

export type BranchSales = {
  branchId: string;
  name: string;
  invoiceCount: number;
  totalPaisa: number;
};

/**
 * One line per shop in `shops` (a shop with no sales shows zero) plus the totals of
 * those lines. Rows of a branch that is not in `shops` are ignored.
 */
export function salesByShop(
  shops: readonly { id: string; name: string }[],
  rows: readonly SalesRow[],
): { lines: BranchSales[]; invoiceCount: number; totalPaisa: number } {
  const lines = shops.map((shop) => {
    const own = rows.filter((r) => r.branchId === shop.id);
    return {
      branchId: shop.id,
      name: shop.name,
      invoiceCount: own.reduce((sum, r) => sum + r.invoiceCount, 0),
      totalPaisa: own.reduce((sum, r) => sum + r.totalPaisa, 0),
    };
  });
  return {
    lines,
    invoiceCount: lines.reduce((sum, l) => sum + l.invoiceCount, 0),
    totalPaisa: lines.reduce((sum, l) => sum + l.totalPaisa, 0),
  };
}
