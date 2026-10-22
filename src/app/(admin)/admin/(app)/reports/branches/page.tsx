import { connection } from "next/server";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireSection } from "@/lib/auth/staff";
import { formatPaisa } from "@/lib/money";
import { formatDayLabel, resolveDateRange, todayInKarachi } from "@/lib/reports/period";
import { fetchSalesSummary, salesByShop } from "@/lib/reports/sales";
import { listUserShops } from "@/lib/sales/branches";
import { createClient } from "@/lib/supabase/server";
import { ReportFrame } from "../report-frame";
import { DataTable } from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";

// Branch comparison (005): sales of every shop the user may see over one date range,
// Pakistan time. A shop with no sales shows zero. Godowns do not sell, so they are
// not listed. Owner sees every shop, branch_manager only their own.
export default async function BranchComparisonPage({
  searchParams,
}: PageProps<"/admin/reports/branches">) {
  await connection(); // "today" differs on every request
  const staff = await requireSection("reports");
  const params = await searchParams;

  const today = todayInKarachi(new Date());
  const { from, to } = resolveDateRange(params.from, params.to, today);

  const supabase = await createClient();
  const shops = await listUserShops(supabase, staff);
  const rows = await fetchSalesSummary(supabase, { from, to, grain: "total" });
  const sales = rows ? salesByShop(shops, rows) : null;

  return (
    <ReportFrame
      title="Branch comparison"
      subtitle={`${formatDayLabel(from)} to ${formatDayLabel(to)} · shops only`}
    >
      <form action="/admin/reports/branches" className="mb-6 flex flex-wrap items-end gap-3 print:hidden rounded-xl border bg-card p-3">
        <label className="grid gap-1 text-sm text-muted-foreground">
          From
          <Input type="date" name="from" defaultValue={from} max={today} required />
        </label>
        <label className="grid gap-1 text-sm text-muted-foreground">
          To
          <Input type="date" name="to" defaultValue={to} max={today} required />
        </label>
        <Button type="submit" variant="outline">
          Show
        </Button>
      </form>

      {!sales && (
        <p role="alert" className="text-sm text-destructive">
          Could not load the report.
        </p>
      )}
      {sales && shops.length === 0 && (
        <EmptyState title="No shops to compare." />
      )}
      {sales && shops.length > 0 && (
        <DataTable>
          <table>
            <thead>
              <tr>
                <th>Shop</th>
                <th className="text-right">Invoices</th>
                <th className="text-right">Subtotal (Rs)</th>
                <th className="text-right">Discount (Rs)</th>
                <th className="text-right">Sales (Rs)</th>
              </tr>
            </thead>
            <tbody>
              {sales.lines.map((line) => (
                <tr key={line.branchId}>
                  <td>{line.name}</td>
                  <td className="text-right tabular-nums">{line.invoiceCount}</td>
                  <td className="text-right tabular-nums">{formatPaisa(line.subtotalPaisa)}</td>
                  <td className="text-right tabular-nums">{formatPaisa(line.discountPaisa)}</td>
                  <td className="text-right tabular-nums">{formatPaisa(line.totalPaisa)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td>Total</td>
                <td className="text-right tabular-nums">{sales.invoiceCount}</td>
                <td className="text-right tabular-nums">{formatPaisa(sales.subtotalPaisa)}</td>
                <td className="text-right tabular-nums">{formatPaisa(sales.discountPaisa)}</td>
                <td className="text-right tabular-nums">{formatPaisa(sales.totalPaisa)}</td>
              </tr>
            </tfoot>
          </table>
        </DataTable>
      )}
    </ReportFrame>
  );
}
