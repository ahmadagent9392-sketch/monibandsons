import { connection } from "next/server";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requireSection } from "@/lib/auth/staff";
import { eachDay, formatDayLabel, resolveDateRange, todayInKarachi } from "@/lib/reports/period";
import { fetchSalesSummary, fillPeriods } from "@/lib/reports/sales";
import { resolveInvoiceBranch } from "@/lib/sales/invoice";
import { listUserShops } from "@/lib/sales/branches";
import { createClient } from "@/lib/supabase/server";
import { ReportFrame } from "../report-frame";
import { SalesTable } from "../sales-table";

// Daily sales (005): one line per day in the range, Pakistan time. Owner sees every
// shop, branch_manager only their own; the database enforces it, the shop picker
// only mirrors it.
export default async function DailySalesPage({
  searchParams,
}: PageProps<"/admin/reports/daily">) {
  await connection(); // "today" differs on every request
  const staff = await requireSection("reports");
  const params = await searchParams;

  const today = todayInKarachi(new Date());
  const { from, to } = resolveDateRange(params.from, params.to, today);

  const supabase = await createClient();
  const shops = await listUserShops(supabase, staff);
  const branchId = resolveInvoiceBranch(
    params.branch,
    shops.map((s) => s.id),
  );
  const branchName = shops.find((s) => s.id === branchId)?.name ?? "All my shops";

  const rows = await fetchSalesSummary(supabase, { from, to, grain: "day", branchId });
  const lines = rows ? fillPeriods(eachDay(from, to), rows) : null;

  return (
    <ReportFrame
      title="Daily sales"
      subtitle={`${formatDayLabel(from)} to ${formatDayLabel(to)} · ${branchName}`}
    >
      <form action="/admin/reports/daily" className="mb-6 flex flex-wrap items-end gap-3 print:hidden rounded-xl border bg-card p-3">
        <label className="grid gap-1 text-sm text-muted-foreground">
          From
          <Input type="date" name="from" defaultValue={from} max={today} required />
        </label>
        <label className="grid gap-1 text-sm text-muted-foreground">
          To
          <Input type="date" name="to" defaultValue={to} max={today} required />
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
      {lines && <SalesTable heading="Day" lines={lines} label={formatDayLabel} />}
    </ReportFrame>
  );
}
