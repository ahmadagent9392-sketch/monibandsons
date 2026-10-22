import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  ArrowRight,
  ClipboardList,
  FileCheck2,
  PackageCheck,
  PackagePlus,
  Plus,
  Receipt,
  ShoppingBag,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { AutoRefresh } from "@/components/admin/auto-refresh";
import { AreaChart } from "@/components/admin/charts/area-chart";
import { BarChart } from "@/components/admin/charts/bar-chart";
import { DonutChart } from "@/components/admin/charts/donut-chart";
import { DataTable } from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { Panel, PanelSkeleton, StatCardSkeleton } from "@/components/admin/panel";
import { StatCard } from "@/components/admin/stat-card";
import { buttonVariants } from "@/components/ui/button";
import { canAccess, type StaffRole } from "@/lib/auth/permissions";
import { requireStaff } from "@/lib/auth/staff";
import { compactRupees } from "@/lib/charts/format";
import { formatPaisa } from "@/lib/money";
import { fetchOrdersDashboard, pendingSummary, slipSummary } from "@/lib/orders/new-orders";
import { formatQuantity } from "@/lib/quantity";
import {
  averageBillPaisa,
  bestDay,
  changeFor,
  dailySeries,
  dashboardRanges,
  firstName,
  greeting,
  hourInKarachi,
  stockLevelPercent,
  sumRange,
  type DashboardRanges,
} from "@/lib/reports/dashboard";
import { fetchLowStock } from "@/lib/reports/low-stock";
import { formatDayLabel, todayInKarachi } from "@/lib/reports/period";
import { fetchSalesSummary, salesByShop, type SalesRow } from "@/lib/reports/sales";
import { listUserShops } from "@/lib/sales/branches";
import { listUserBranches } from "@/lib/stock/branches";
import { createClient } from "@/lib/supabase/server";

// Dashboard (005 D2, 012 D2, UI-01 P3). What each role sees is unchanged in kind:
// owner and branch_manager see sales, low stock and online orders for their branches;
// a cashier sees sales and the full low-stock list for their own shop; online_staff
// sees online orders only. Every figure is read with the user's session, so RLS limits
// it to their branches. One sales_summary call feeds every sales card and chart, and
// each block waits for its own data inside its own Suspense boundary.
const LOW_LIMIT: Record<StaffRole, number> = {
  owner: 10,
  branch_manager: 10,
  cashier: 50,
  online_staff: 0,
};

type Staff = Awaited<ReturnType<typeof requireStaff>>;
type Db = Awaited<ReturnType<typeof createClient>>;
type Shop = { id: string; name: string };
type SalesResult = { shops: Shop[]; rows: SalesRow[] | null; ranges: DashboardRanges };
type SalesData = Promise<SalesResult>;
type OrdersData = ReturnType<typeof fetchOrdersDashboard>;
type LowData = ReturnType<typeof fetchLowStock>;

const money = (paisa: number) => `Rs ${formatPaisa(paisa)}`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

async function loadSales(supabase: Db, staff: Staff, today: string): SalesData {
  const ranges = dashboardRanges(today);
  try {
    const [shops, rows] = await Promise.all([
      listUserShops(supabase, staff),
      fetchSalesSummary(supabase, { from: ranges.from, to: ranges.to, grain: "day" }),
    ]);
    return { shops, rows, ranges };
  } catch {
    return { shops: [], rows: null, ranges };
  }
}

async function loadLowStock(supabase: Db, staff: Staff): LowData {
  try {
    const branches = await listUserBranches(supabase, staff);
    return await fetchLowStock(supabase, branches, LOW_LIMIT[staff.role]);
  } catch {
    return null;
  }
}

export default async function AdminHome() {
  // "Today" differs on every request: wait for one before reading the clock.
  await connection();
  const staff = await requireStaff();
  const now = new Date();
  const today = todayInKarachi(now);
  const supabase = await createClient();

  const showSales = staff.role !== "online_staff";
  const showOrders = canAccess(staff.role, "orders");
  const canReceive = staff.role === "owner" || staff.role === "branch_manager";

  // Start every read now; each block below waits only for what it needs.
  const sales = showSales ? loadSales(supabase, staff, today) : null;
  const orders = showOrders ? fetchOrdersDashboard(supabase).catch(() => null) : null;
  const low = showSales ? loadLowStock(supabase, staff) : null;

  const kpiColumns = showSales && showOrders ? "xl:grid-cols-4" : showSales ? "xl:grid-cols-3" : "xl:grid-cols-2";

  return (
    <main className="mx-auto w-full max-w-7xl p-4 lg:p-8">
      <AutoRefresh />
      <PageHeader
        title="Dashboard"
        description={`${greeting(hourInKarachi(now))}, ${firstName(staff.fullName)} · ${formatDayLabel(today)}`}
        actions={
          <>
            {canAccess(staff.role, "pos") && (
              <Link href="/admin/pos" className={buttonVariants({ size: "lg" })}>
                <Plus aria-hidden="true" />
                New sale
              </Link>
            )}
            {canReceive && (
              <Link href="/admin/stock/receive" className={buttonVariants({ variant: "outline", size: "lg" })}>
                <PackagePlus aria-hidden="true" />
                Receive stock
              </Link>
            )}
            {showOrders && (
              <Link href="/admin/orders" className={buttonVariants({ variant: "outline", size: "lg" })}>
                <ClipboardList aria-hidden="true" />
                Order board
              </Link>
            )}
          </>
        }
      />

      <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${kpiColumns}`}>
        {sales && (
          <Suspense
            fallback={
              <>
                <StatCardSkeleton />
                <StatCardSkeleton />
                <StatCardSkeleton />
              </>
            }
          >
            <SalesKpis sales={sales} today={today} />
          </Suspense>
        )}
        {orders && (
          <Suspense
            fallback={
              <>
                <StatCardSkeleton />
                {!showSales && <StatCardSkeleton />}
              </>
            }
          >
            <OrderKpis orders={orders} showSlipCard={!showSales} />
          </Suspense>
        )}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {sales && (
          <div className={`min-w-0 *:h-full ${orders ? "lg:col-span-2" : "lg:col-span-3"}`}>
            <Suspense fallback={<PanelSkeleton bodyClassName="h-56" />}>
              <TrendPanel sales={sales} today={today} />
            </Suspense>
          </div>
        )}
        {orders && (
          <div className={`min-w-0 *:h-full ${sales ? "" : "lg:col-span-3"}`}>
            <Suspense fallback={<PanelSkeleton bodyClassName="h-56" />}>
              <OrdersPanel orders={orders} />
            </Suspense>
          </div>
        )}
        {sales && low && (
          <Suspense
            fallback={
              <>
                <PanelSkeleton className="lg:col-span-2" />
                <PanelSkeleton />
              </>
            }
          >
            <LowStockRow sales={sales} low={low} today={today} />
          </Suspense>
        )}
      </div>
    </main>
  );
}

// ---- KPI cards -------------------------------------------------------------

async function SalesKpis({ sales, today }: { sales: SalesData; today: string }) {
  const { rows, ranges } = await sales;
  if (!rows) {
    return <StatCard label="Sales" value="—" icon={Wallet} hint="Could not load today's sales." className="sm:col-span-2" />;
  }

  const day = sumRange(rows, today, today);
  const month = sumRange(rows, ranges.monthFrom, today);
  const lastMonth = sumRange(rows, ranges.prevMonthFrom, ranges.prevMonthTo);
  const average = averageBillPaisa(day.totalPaisa, day.invoiceCount);
  const change = changeFor(month.totalPaisa, lastMonth.totalPaisa, "vs last month");

  return (
    <>
      <StatCard
        label="Today's sales"
        value={money(day.totalPaisa)}
        icon={Wallet}
        tone="indigo"
        hint={`from ${plural(day.invoiceCount, "invoice", "invoices")}`}
      />
      <StatCard
        label="Average bill"
        value={average === null ? "—" : money(average)}
        icon={Receipt}
        tone="teal"
        hint={average === null ? "No invoices yet today" : "per invoice today"}
      />
      <StatCard
        label="Month to date"
        value={money(month.totalPaisa)}
        icon={TrendingUp}
        tone="amber"
        change={change}
        hint={change || lastMonth.totalPaisa > 0 ? undefined : "No sales last month to compare"}
      />
    </>
  );
}

async function OrderKpis({ orders, showSlipCard }: { orders: OrdersData; showSlipCard: boolean }) {
  const data = await orders;
  if (!data) {
    return <StatCard label="Pending orders" value="—" icon={ClipboardList} tone="rose" hint="Could not load new orders." />;
  }
  return (
    <>
      <StatCard
        label="Pending orders"
        value={data.pending}
        icon={ClipboardList}
        tone="rose"
        href="/admin/orders"
        hint={data.pending === 0 ? "No new orders" : (slipSummary(data.slips) ?? "Waiting to be confirmed")}
      />
      {showSlipCard && (
        <StatCard
          label="Slips to review"
          value={data.slips}
          icon={FileCheck2}
          tone="amber"
          href="/admin/orders"
          hint={data.slips === 0 ? "Nothing waiting" : "Bank-transfer slips"}
        />
      )}
    </>
  );
}

// ---- Panels ----------------------------------------------------------------

async function TrendPanel({ sales, today }: { sales: SalesData; today: string }) {
  const { rows, ranges, shops } = await sales;
  if (!rows) {
    return (
      <Panel title="Sales, last 30 days">
        <p role="alert" className="text-sm text-destructive">
          Could not load sales.
        </p>
      </Panel>
    );
  }
  if (shops.length === 0) {
    return (
      <Panel title="Sales, last 30 days">
        <EmptyState
          icon={ShoppingBag}
          title="You are not linked to a shop yet"
          description="Ask the owner to assign one."
          className="border-0"
        />
      </Panel>
    );
  }

  const series = dailySeries(rows, ranges.last30From, today);
  const total = series.reduce((sum, line) => sum + line.totalPaisa, 0);
  const best = bestDay(series);
  const summary = best
    ? `Sales over the last 30 days: ${money(total)} in total. Best day ${formatDayLabel(best.period)}, ${money(best.totalPaisa)}.`
    : "No sales in the last 30 days.";

  return (
    <Panel
      title="Sales, last 30 days"
      description={best ? `Best day: ${formatDayLabel(best.period)} · ${money(best.totalPaisa)}` : "No sales in the last 30 days"}
      action={<span className="text-lg font-semibold tabular-nums">{money(total)}</span>}
      bodyClassName="flex items-center *:w-full"
    >
      <AreaChart
        values={series.map((line) => line.totalPaisa)}
        labels={series.map((line) => line.period)}
        summary={summary}
        format={money}
        axisFormat={compactRupees}
      />
    </Panel>
  );
}

async function OrdersPanel({ orders }: { orders: OrdersData }) {
  const data = await orders;
  if (!data) {
    return (
      <Panel title="Online orders">
        <p role="alert" className="text-sm text-destructive">
          Could not load new orders.
        </p>
      </Panel>
    );
  }

  const total = data.byStatus.reduce((sum, s) => sum + s.count, 0);
  const slips = slipSummary(data.slips);
  return (
    <Panel
      title="Online orders"
      description="All orders by status"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div>
            <p className={data.pending > 0 ? "font-semibold" : "text-muted-foreground"}>{pendingSummary(data.pending)}</p>
            {slips && <p className="text-xs font-medium text-warning-foreground">{slips}</p>}
          </div>
          <Link href="/admin/orders" className={buttonVariants({ variant: "outline", size: "sm" })}>
            Open the order board
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      }
    >
      <DonutChart
        items={data.byStatus.map((s) => ({ label: s.label, value: s.count }))}
        summary={`Online orders by status: ${total} in total, ${data.pending} pending.`}
        centerLabel="orders"
        emptyText="No orders yet"
      />
    </Panel>
  );
}

async function LowStockRow({ sales, low, today }: { sales: SalesData; low: LowData; today: string }) {
  const [{ shops, rows }, lowStock] = await Promise.all([sales, low]);
  const byShop = rows && shops.length > 1 ? salesByShop(shops, rows.filter((row) => row.period === today)) : null;

  return (
    <>
      <div className={`min-w-0 *:h-full ${byShop ? "lg:col-span-2" : "lg:col-span-3"}`}>
        <LowStockPanel low={lowStock} />
      </div>
      {byShop && (
        <div className="min-w-0 *:h-full">
          <Panel title="Sales by shop today" description={`${plural(byShop.invoiceCount, "invoice", "invoices")} in all`}>
            {byShop.totalPaisa === 0 ? (
              <EmptyState icon={Receipt} title="No sales yet today" description="Each shop appears here after its first sale." className="border-0" />
            ) : (
              <BarChart
                width={320}
                items={byShop.lines.map((line) => ({ label: line.name, value: line.totalPaisa }))}
                summary={`Sales by shop today: ${money(byShop.totalPaisa)} in total.`}
                format={money}
                axisFormat={compactRupees}
              />
            )}
          </Panel>
        </div>
      )}
    </>
  );
}

function LowStockPanel({ low }: { low: Awaited<LowData> }) {
  if (!low) {
    return (
      <Panel title="Low stock">
        <p role="alert" className="text-sm text-destructive">
          Could not load low stock.
        </p>
      </Panel>
    );
  }
  if (low.total === 0) {
    return (
      <Panel title="Low stock">
        <EmptyState icon={PackageCheck} title="Nothing is low" description="Every product is above its minimum." className="border-0" />
      </Panel>
    );
  }

  return (
    <Panel
      title="Low stock"
      description={
        low.total > low.items.length
          ? `Showing ${low.items.length} of ${low.total} low items`
          : `${plural(low.total, "item is", "items are")} at or below the minimum`
      }
      action={
        <Link href="/admin/stock?low=1" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
          See low stock by branch
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      }
      flush
    >
      <DataTable bare>
        <table className="sm:min-w-[520px]">
          <thead>
            <tr>
              <th>Product</th>
              <th>Branch</th>
              <th className="text-right">On hand</th>
              <th className="text-right">Minimum</th>
              <th aria-label="Level" className="hidden w-24 sm:table-cell" />
            </tr>
          </thead>
          <tbody>
            {low.items.map((item) => {
              const level = stockLevelPercent(item.onHand, item.minQuantity);
              return (
                <tr key={`${item.branchId}-${item.productName}`}>
                  <td className="font-medium">{item.productName}</td>
                  <td>{item.branchName}</td>
                  <td className="text-right tabular-nums">
                    {formatQuantity(item.onHand)} {item.unit}
                  </td>
                  <td className="text-right tabular-nums">
                    {item.minQuantity === null ? "—" : formatQuantity(item.minQuantity)}
                  </td>
                  <td className="hidden sm:table-cell">
                    {level !== null && (
                      <div aria-hidden="true" className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                        <div
                          className={level < 50 ? "h-full rounded-full bg-destructive" : "h-full rounded-full bg-chart-3"}
                          style={{ width: `${level}%` }}
                        />
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </DataTable>
    </Panel>
  );
}
