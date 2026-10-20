import Link from "next/link";
import { connection } from "next/server";
import { AutoRefresh } from "@/components/admin/auto-refresh";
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
    <main className="mx-auto w-full max-w-4xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
        Signed in as {staff.fullName} ({staff.role.replace("_", " ")}).
      </p>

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
        <div className="rounded-lg border p-4">
          <p className={counts.pending > 0 ? "text-xl font-semibold" : "text-zinc-600 dark:text-zinc-400"}>
            {pendingSummary(counts.pending)}
          </p>
          {slipSummary(counts.slips) && (
            <p className="mt-1 text-sm font-medium text-amber-700 dark:text-amber-500">{slipSummary(counts.slips)}</p>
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
          Today&apos;s sales <span className="text-sm font-normal text-zinc-500">({today})</span>
        </h2>
        {!sales && (
          <p role="alert" className="text-sm text-red-600">
            Could not load today&apos;s sales.
          </p>
        )}
        {sales && shops.length === 0 && (
          <p className="text-zinc-600 dark:text-zinc-400">
            You are not linked to a shop yet. Ask the owner to assign one.
          </p>
        )}
        {sales && shops.length > 0 && (
          <>
            <p className="mb-3">
              <span className="text-3xl font-semibold tabular-nums">Rs {formatPaisa(sales.totalPaisa)}</span>{" "}
              <span className="text-sm text-zinc-500">
                from {sales.invoiceCount} {sales.invoiceCount === 1 ? "invoice" : "invoices"}
              </span>
            </p>
            {shops.length > 1 && (
              <table className="w-full text-left text-sm">
                <thead className="border-b text-zinc-500">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Shop</th>
                    <th className="py-2 pr-4 text-right font-medium">Invoices</th>
                    <th className="py-2 text-right font-medium">Sales (Rs)</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.lines.map((line) => (
                    <tr key={line.branchId} className="border-b">
                      <td className="py-2 pr-4">{line.name}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{line.invoiceCount}</td>
                      <td className="py-2 text-right tabular-nums">{formatPaisa(line.totalPaisa)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
          <p className="text-zinc-600 dark:text-zinc-400">Nothing is low.</p>
        )}
        {low && low.items.length > 0 && (
          <>
            <table className="w-full text-left text-sm">
              <thead className="border-b text-zinc-500">
                <tr>
                  <th className="py-2 pr-4 font-medium">Product</th>
                  <th className="py-2 pr-4 font-medium">Branch</th>
                  <th className="py-2 pr-4 text-right font-medium">On hand</th>
                  <th className="py-2 text-right font-medium">Minimum</th>
                </tr>
              </thead>
              <tbody>
                {low.items.map((item) => (
                  <tr key={`${item.branchId}-${item.productName}`} className="border-b">
                    <td className="py-2 pr-4">{item.productName}</td>
                    <td className="py-2 pr-4">{item.branchName}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">
                      {formatQuantity(item.onHand)} {item.unit}
                    </td>
                    <td className="py-2 text-right tabular-nums">
                      {item.minQuantity === null ? "—" : formatQuantity(item.minQuantity)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-sm text-zinc-500">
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
