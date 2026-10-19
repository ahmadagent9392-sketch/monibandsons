import Link from "next/link";
import { redirect } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { formatPaisa } from "@/lib/money";
import {
  ADMIN_ORDER_COLUMNS,
  mapAdminOrderRows,
  ORDER_PAGE_SIZE,
  orderPageRange,
  parseOrderPage,
  paymentLabel,
  statusLabel,
  totalOrderPages,
} from "@/lib/orders/order";
import { formatReceived } from "@/lib/site/inquiries-admin";
import { createClient } from "@/lib/supabase/server";

const pageHref = (page: number) => (page > 1 ? `/admin/orders?page=${page}` : "/admin/orders");

// Online orders (009 D3): read only, newest first. owner, branch_manager and
// online_staff may open the page; the session client is used, so RLS decides
// which orders each of them sees (009 P8). Status actions come with 010 / 012.
export default async function OrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  await requireSection("orders");
  const page = parseOrderPage((await searchParams).page);
  const { from, to } = orderPageRange(page);

  const supabase = await createClient();
  const list = await supabase
    .from("orders")
    .select(ADMIN_ORDER_COLUMNS, { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);

  // A page past the end (an old link) makes PostgREST answer "range not
  // satisfiable". Start again from page 1, not an error.
  if (list.error?.code === "PGRST103") redirect("/admin/orders");

  let orders: ReturnType<typeof mapAdminOrderRows> = [];
  let failed = list.error !== null;
  if (!failed) {
    try {
      orders = mapAdminOrderRows(list.data);
    } catch {
      failed = true;
    }
  }
  const total = list.count ?? 0;
  const pages = totalOrderPages(total);

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Online orders</h1>
      <p className="mt-1 text-sm text-zinc-500">
        Orders placed on the website, newest first. Orders arrive as Pending; confirming and other status changes are
        not available yet.
      </p>

      {failed && (
        <p role="alert" className="mt-6 text-sm text-red-600">
          Could not load orders.
        </p>
      )}

      {!failed && total === 0 && <p className="mt-6 text-zinc-600 dark:text-zinc-400">No orders yet.</p>}

      {!failed && orders.length > 0 && (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b text-zinc-500">
              <tr>
                <th scope="col" className="py-2 pr-3 font-medium">Order</th>
                <th scope="col" className="py-2 pr-3 font-medium">Placed</th>
                <th scope="col" className="py-2 pr-3 font-medium">Customer</th>
                <th scope="col" className="py-2 pr-3 font-medium">Pickup / delivery</th>
                <th scope="col" className="py-2 pr-3 font-medium">Payment</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Total (Rs)</th>
                <th scope="col" className="py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {orders.map((order) => (
                <tr key={order.id}>
                  <td className="py-2 pr-3">
                    <Link href={`/admin/orders/${order.id}`} className="font-mono font-medium hover:underline">
                      {order.number}
                    </Link>
                  </td>
                  <td className="py-2 pr-3 whitespace-nowrap">{formatReceived(order.createdAt)}</td>
                  <td className="py-2 pr-3">
                    <span className="break-words">{order.customerName}</span>
                    <br />
                    <span className="text-zinc-500">{order.customerPhone}</span>
                  </td>
                  <td className="py-2 pr-3">
                    {order.fulfilment === "pickup" ? `Pickup: ${order.shopName ?? "unknown shop"}` : "Delivery"}
                  </td>
                  <td className="py-2 pr-3">{paymentLabel(order.paymentMethod)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatPaisa(order.totalPaisa)}</td>
                  <td className="py-2">{statusLabel(order.status)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!failed && total > 0 && orders.length === 0 && (
        <p className="mt-6 text-zinc-600 dark:text-zinc-400">Nothing on this page.</p>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-8 flex items-center justify-between gap-3">
          {page > 1 ? (
            <Link href={pageHref(page - 1)} className={buttonVariants({ variant: "outline" })}>
              Previous
            </Link>
          ) : (
            <span />
          )}
          <p className="text-sm text-zinc-500">
            Page {page} of {pages} · {ORDER_PAGE_SIZE} per page
          </p>
          {page < pages ? (
            <Link href={pageHref(page + 1)} className={buttonVariants({ variant: "outline" })}>
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </main>
  );
}
