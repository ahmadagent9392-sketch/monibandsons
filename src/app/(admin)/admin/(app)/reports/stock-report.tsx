import { Button } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { formatQuantity } from "@/lib/quantity";
import { fetchStockRows } from "@/lib/reports/stock";
import { resolveInvoiceBranch } from "@/lib/sales/invoice";
import { listUserBranches } from "@/lib/stock/branches";
import { createClient } from "@/lib/supabase/server";
import { ReportFrame } from "./report-frame";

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
        <form action={path} className="mb-6 flex flex-wrap items-end gap-3 print:hidden">
          <label className="grid gap-1 text-sm text-zinc-500">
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
        <p role="alert" className="text-sm text-red-600">
          Could not load the report.
        </p>
      )}
      {rows && rows.length === 0 && (
        <p className="text-zinc-600 dark:text-zinc-400">
          {lowOnly ? "Nothing is low." : "No stock recorded yet."}
        </p>
      )}
      {rows && rows.length > 0 && (
        <table className="w-full text-left text-sm">
          <thead className="border-b text-zinc-500 print:text-black">
            <tr>
              <th className="py-2 pr-4 font-medium">Branch</th>
              <th className="py-2 pr-4 font-medium">Product</th>
              <th className="py-2 pr-4 font-medium">Unit</th>
              <th className="py-2 pr-4 text-right font-medium">On hand</th>
              <th className="py-2 pr-4 text-right font-medium">Minimum</th>
              <th className="py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.branchId}-${r.productId}`} className="border-b break-inside-avoid">
                <td className="py-2 pr-4">{r.branchName}</td>
                <td className="py-2 pr-4">{r.productName}</td>
                <td className="py-2 pr-4">{r.unit}</td>
                <td className="py-2 pr-4 text-right tabular-nums">{formatQuantity(r.onHand)}</td>
                <td className="py-2 pr-4 text-right tabular-nums">
                  {r.minQuantity === null ? "—" : formatQuantity(r.minQuantity)}
                </td>
                <td className="py-2">
                  {r.isLow ? (
                    <span className="font-medium text-red-600 print:text-black">Low</span>
                  ) : (
                    <span className="text-zinc-500 print:text-black">OK</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </ReportFrame>
  );
}
