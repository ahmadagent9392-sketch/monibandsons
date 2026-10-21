import { Button } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { formatQuantity } from "@/lib/quantity";
import { fetchStockRows } from "@/lib/reports/stock";
import { resolveInvoiceBranch } from "@/lib/sales/invoice";
import { listUserBranches } from "@/lib/stock/branches";
import { createClient } from "@/lib/supabase/server";
import { ReportFrame } from "./report-frame";
import { DataTable } from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";
import { Badge } from "@/components/admin/status-badge";

// Shared by the stock on hand report and the low-stock report (005): same table,
// the low-stock one is filtered. Quantities only (D4). Shows godowns too, because
// stock lives there. Owner sees every branch, branch_manager only their own; the
// database enforces it (RLS on the stock_on_hand view), the picker only mirrors it.
export async function StockReport({
  title,
  path,
  lowOnly,
  branchParam,
}: {
  title: string;
  path: string;
  lowOnly: boolean;
  branchParam: unknown;
}) {
  const staff = await requireSection("reports");

  const supabase = await createClient();
  const branches = await listUserBranches(supabase, staff);
  const branchId = resolveInvoiceBranch(
    branchParam,
    branches.map((b) => b.id),
  );
  const branchName = branches.find((b) => b.id === branchId)?.name ?? "All my branches";

  const rows = await fetchStockRows(supabase, branches, { branchId, lowOnly });

  return (
    <ReportFrame
      title={title}
      subtitle={`${branchName}${rows ? ` · ${rows.length} ${rows.length === 1 ? "item" : "items"}` : ""}`}
    >
      {branches.length > 1 && (
        <form action={path} className="mb-6 flex flex-wrap items-end gap-3 rounded-xl border bg-card p-3 print:hidden">
          <label className="grid gap-1 text-sm text-muted-foreground">
            Branch
            <select
              name="branch"
              defaultValue={branchId ?? ""}
              className="h-9 rounded-md border bg-transparent px-3 text-sm text-foreground"
            >
              <option value="">All my branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" variant="outline">
            Show
          </Button>
        </form>
      )}

      {!rows && (
        <p role="alert" className="text-sm text-destructive">
          Could not load the report.
        </p>
      )}
      {rows && rows.length === 0 && (
        <EmptyState title={lowOnly ? "Nothing is low." : "No stock recorded yet."} />
      )}
      {rows && rows.length > 0 && (
        <DataTable>
          <table>
            <thead>
              <tr>
                <th>Branch</th>
                <th>Product</th>
                <th>Unit</th>
                <th className="text-right">On hand</th>
                <th className="text-right">Minimum</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.branchId}-${r.productId}`} className="border-b break-inside-avoid">
                  <td>{r.branchName}</td>
                  <td>{r.productName}</td>
                  <td>{r.unit}</td>
                  <td className="text-right tabular-nums">{formatQuantity(r.onHand)}</td>
                  <td className="text-right tabular-nums">
                    {r.minQuantity === null ? "—" : formatQuantity(r.minQuantity)}
                  </td>
                  <td>
                    {r.isLow ? (
                      <Badge tone="danger" className="print:bg-transparent print:p-0 print:text-black">Low</Badge>
                    ) : (
                      <Badge tone="success" className="print:bg-transparent print:p-0 print:text-black">OK</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTable>
      )}
    </ReportFrame>
  );
}
