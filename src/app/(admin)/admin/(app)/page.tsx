import Link from "next/link";
import { connection } from "next/server";
import { Receipt, ShoppingBag, Wallet } from "lucide-react";
import { AutoRefresh } from "@/components/admin/auto-refresh";
import { DataTable } from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { StatCard } from "@/components/admin/stat-card";
import { buttonVariants } from "@/components/ui/button";
import { canAccess, sectionsFor, type StaffRole } from "@/lib/auth/permissions";
import { requireStaff } from "@/lib/auth/staff";
import { formatPaisa } from "@/lib/money";
import { fetchNewOrderCounts, pendingSummary, slipSummary } from "@/lib/orders/new-orders";
import { formatQuantity } from "@/lib/quantity";
import { fetchLowStock } from "@/lib/reports/low-stock";
import { todayInKarachi } from "@/lib/reports/period";
import { fetchSalesSummary, salesByShop } from "@/lib/reports/sales";
import { listUserShops } from "@/lib/sales/branches";
import { listUserBranches } from "@/lib/stock/branches";
import { createClient } from "@/lib/supabase/server";

// Dashboard (005 D2). Owner and branch_manager see today's sales and low stock for
// their branches; a cashier sees the same for their own shop (the full low list,
// since they have no report pages); online_staff sees quick links only. Every figure
// is read with the user's session, so RLS limits it to their branches.
const LOW_LIMIT: Record<StaffRole, number> = {
  owner: 10,
  branch_manager: 10,
  cashier: 50,
  online_staff: 0,
};

export default async function AdminHome() {
  // "Today" differs on every request: wait for one before reading the clock.
  await connection();
  const staff = await requireStaff();
  const today = todayInKarachi(new Date());
  const links = sectionsFor(staff.role).filter((s) => s.key !== "dashboard");

  return (
    <main className="mx-auto w-full max-w-6xl p-4 lg:p-8">
      <PageHeader
        title="Dashboard"
        description={`Signed in as ${staff.fullName} (${staff.role.replace("_", " ")}).`}
      />

      <AutoRefresh />

      {canAccess(staff.role, "orders") && <NewOrders />}

      {staff.role !== "online_staff" && <Figures staff={staff} today={today} />}

      <section aria-labelledby="links-heading" className="mt-10">
        <h2 id="links-heading" className="mb-3 text-lg font-medium">
          Quick links
        </h2>
        <div className="flex flex-wrap gap-2">
          {links.map((link) => (
            <Link key={link.key} href={link.href} className={buttonVariants({ variant: "outline" })}>
              {link.label}
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}

// New-order alert (012 D2): Pending orders and slips waiting for review, as far as
// RLS lets this person see them. The page refreshes itself every minute.
async function NewOrders() {
  const counts = await fetchNewOrderCounts(await createClient());

  return (
    <section aria-labelledby="new-orders-heading" className="mt-8">
      <h2 id="new-orders-heading" className="mb-3 text-lg font-medium">
        New orders
      </h2>
      {!counts && (
        <p role="alert" className="text-sm text-red-600">
          Could not load new orders.
        </p>
      )}
      {counts && (
        <div className="rounded-xl border bg-card p-4">
          <p className={counts.pending > 0 ? "text-xl font-semibold" : "text-muted-foreground"}>
            {pendingSummary(counts.pending)}
          </p>
          {slipSummary(counts.slips) && (
            <p className="mt-1 text-sm font-medium text-warning-foreground">{slipSummary(counts.slips)}</p>
          )}
          <p className="mt-3">
            <Link href="/admin/orders" className={buttonVariants({ variant: "outline" })}>
              Open the order board
            </Link>
          </p>
        </div>
      )}
    </section>
  );
}

async function Figures({
  staff,
  today,
}: {
  staff: Awaited<ReturnType<typeof requireStaff>>;
  today: string;
}) {
  const supabase = await createClient();
  const [shops, branches] = await Promise.all([
    listUserShops(supabase, staff),
    listUserBranches(supabase, staff),
  ]);
  const [rows, low] = await Promise.all([
    fetchSalesSummary(supabase, { from: today, to: today, grain: "total" }),
    fetchLowStock(supabase, branches, LOW_LIMIT[staff.role]),
  ]);
  const sales = rows ? salesByShop(shops, rows) : null;

  return (
    <>
      <section aria-labelledby="sales-heading" className="mt-8">
        <h2 id="sales-heading" className="mb-3 text-lg font-medium">
          Today&apos;s sales <span className="text-sm font-normal text-muted-foreground">({today})</span>
        </h2>
        {!sales && (
          <p role="alert" className="text-sm text-red-600">
            Could not load today&apos;s sales.
          </p>
        )}
        {sales && shops.length === 0 && (
          <EmptyState
            icon={ShoppingBag}
            title="You are not linked to a shop yet"
            description="Ask the owner to assign one."
          />
        )}
        {sales && shops.length > 0 && (
          <>
            <div className="mb-4 grid gap-3 sm:grid-cols-2">
              <StatCard label="Sales" value={`Rs ${formatPaisa(sales.totalPaisa)}`} icon={Wallet} />
              <StatCard
                label="Invoices"
                value={sales.invoiceCount}
                icon={Receipt}
                hint={sales.invoiceCount === 1 ? "invoice today" : "invoices today"}
              />
            </div>
            {shops.length > 1 && (
              <DataTable>
              <table>
                <thead>
                  <tr>
                    <th>Shop</th>
                    <th className="text-right">Invoices</th>
                    <th className="text-right">Sales (Rs)</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.lines.map((line) => (
                    <tr key={line.branchId}>
                      <td>{line.name}</td>
                      <td className="text-right tabular-nums">{line.invoiceCount}</td>
                      <td className="text-right tabular-nums">{formatPaisa(line.totalPaisa)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </DataTable>
            )}
          </>
        )}
      </section>

      <section aria-labelledby="low-heading" className="mt-10">
        <h2 id="low-heading" className="mb-3 text-lg font-medium">
          Low stock
        </h2>
        {!low && (
          <p role="alert" className="text-sm text-red-600">
            Could not load low stock.
          </p>
        )}
        {low && low.total === 0 && (
          <EmptyState title="Nothing is low" description="Every product is above its minimum." />
        )}
        {low && low.items.length > 0 && (
          <>
            <DataTable>
              <table className="min-w-[480px]">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Branch</th>
                    <th className="text-right">On hand</th>
                    <th className="text-right">Minimum</th>
                  </tr>
                </thead>
                <tbody>
                  {low.items.map((item) => (
                    <tr key={`${item.branchId}-${item.productName}`}>
                      <td>{item.productName}</td>
                      <td>{item.branchName}</td>
                      <td className="text-right tabular-nums">
                        {formatQuantity(item.onHand)} {item.unit}
                      </td>
                      <td className="text-right tabular-nums">
                        {item.minQuantity === null ? "—" : formatQuantity(item.minQuantity)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </DataTable>
            <p className="mt-3 text-sm text-muted-foreground">
              {low.total > low.items.length
                ? `Showing ${low.items.length} of ${low.total} low items. `
                : ""}
              <Link href="/admin/stock?low=1" className="underline">
                See low stock by branch
              </Link>
            </p>
          </>
        )}
      </section>
    </>
  );
}
