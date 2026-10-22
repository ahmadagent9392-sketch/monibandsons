import { connection } from "next/server";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireSection } from "@/lib/auth/staff";
import {
  formatMonthLabel,
  monthPeriods,
  resolveYear,
  todayInKarachi,
  yearRange,
} from "@/lib/reports/period";
import { fetchSalesSummary, fillPeriods } from "@/lib/reports/sales";
import { resolveInvoiceBranch } from "@/lib/sales/invoice";
import { listUserShops } from "@/lib/sales/branches";
import { createClient } from "@/lib/supabase/server";
import { ReportFrame } from "../report-frame";
import { SalesTable } from "../sales-table";

// Monthly sales (005): the 12 months of one year, Pakistan time. Same access rules
// as the daily report.
export default async function MonthlySalesPage({
  searchParams,
}: PageProps<"/admin/reports/monthly">) {
  await connection(); // "today" differs on every request
  const staff = await requireSection("reports");
  const params = await searchParams;

  const today = todayInKarachi(new Date());
  const year = resolveYear(params.year, today);
  const { from, to } = yearRange(year);

  const supabase = await createClient();
  const shops = await listUserShops(supabase, staff);
  const branchId = resolveInvoiceBranch(
    params.branch,
    shops.map((s) => s.id),
  );
  const branchName = shops.find((s) => s.id === branchId)?.name ?? "All my shops";

  const rows = await fetchSalesSummary(supabase, { from, to, grain: "month", branchId });
  const lines = rows ? fillPeriods(monthPeriods(year), rows) : null;

  return (
    <ReportFrame title="Monthly sales" subtitle={`${year} · ${branchName}`}>
      <form action="/admin/reports/monthly" className="mb-6 flex flex-wrap items-end gap-3 print:hidden rounded-xl border bg-card p-3">
        <label className="grid gap-1 text-sm text-muted-foreground">
          Year
          <Input
            type="number"
            name="year"
            defaultValue={year}
            min={2000}
            max={Number(today.slice(0, 4))}
            step={1}
            required
          />
        </label>
        {shops.length > 1 && (
          <label className="grid gap-1 text-sm text-muted-foreground">
            Shop
            <select
              name="branch"
              defaultValue={branchId ?? ""}
              className="h-9 rounded-md border bg-transparent px-3 text-sm text-foreground"
            >
              <option value="">All my shops</option>
              {shops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <Button type="submit" variant="outline">
          Show
        </Button>
      </form>

      {!lines && (
        <p role="alert" className="text-sm text-destructive">
          Could not load the report.
        </p>
      )}
      {lines && <SalesTable heading="Month" lines={lines} label={formatMonthLabel} />}
    </ReportFrame>
  );
}
