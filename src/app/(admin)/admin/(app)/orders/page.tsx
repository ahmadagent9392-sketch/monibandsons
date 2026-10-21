import Link from "next/link";
import { redirect } from "next/navigation";
import { AutoRefresh } from "@/components/admin/auto-refresh";
import { buttonVariants } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { getSiteUrl } from "@/lib/catalog/public";
import { formatPaisa } from "@/lib/money";
import {
  BOARD_TABS,
  boardHref,
  boardSearch,
  BOARD_SEARCH_MAX,
  parseBoardParams,
  quickNextAction,
  whatsappLink,
} from "@/lib/orders/board";
import {
  ADMIN_ORDER_COLUMNS,
  mapAdminOrderRows,
  ORDER_PAGE_SIZE,
  orderPageRange,
  paymentLabel,
  statusLabel,
  totalOrderPages,
} from "@/lib/orders/order";
import { formatReceived } from "@/lib/site/inquiries-admin";
import { listUserBranches } from "@/lib/stock/branches";
import { createClient } from "@/lib/supabase/server";
import { QuickAction } from "./quick-action";

// Staff order board (012). owner, branch_manager and online_staff may open the
// page; the session client is used, so RLS decides which orders each of them
// sees, in the list and in the tab counts (009 P8, 012 P1). The row button only
// posts to change_order_status, which re-checks everything.
export default async function OrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  const staff = await requireSection("orders");
  const params = parseBoardParams(await searchParams);
  const search = boardSearch(params.q);
  const { from, to } = orderPageRange(params.page);

  const trackUrl = `${getSiteUrl()}/track`;
  const supabase = await createClient();

  // Branch and search apply to the list and to every tab count; the tab itself
  // adds the status.
  const filtered = (columns: string, options?: { count: "exact"; head?: boolean }) => {
    let query = supabase.from("orders").select(columns, options);
    if (params.branch) query = query.eq("branch_id", params.branch);
    if (search) query = query.ilike(search.column, search.pattern);
    return query;
  };

  const tabStatuses = BOARD_TABS.filter((tab) => tab.value !== "all");
  const [list, counts, branches] = await Promise.all([
    (params.status === "all"
      ? filtered(ADMIN_ORDER_COLUMNS, { count: "exact" })
      : filtered(ADMIN_ORDER_COLUMNS, { count: "exact" }).eq("status", params.status)
    )
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to),
    Promise.all([
      filtered("id", { count: "exact", head: true }),
      ...tabStatuses.map((tab) => filtered("id", { count: "exact", head: true }).eq("status", tab.value)),
    ]),
    listUserBranches(supabase, staff),
  ]);

  // A page past the end (an old link) makes PostgREST answer "range not
  // satisfiable". Start again from page 1, not an error.
  if (list.error?.code === "PGRST103") redirect(boardHref(params, { page: 1 }));

  let orders: ReturnType<typeof mapAdminOrderRows> = [];
  let failed = list.error !== null || counts.some((result) => result.error !== null);
  if (!failed) {
    try {
      orders = mapAdminOrderRows(list.data);
    } catch {
      failed = true;
    }
  }
  const total = list.count ?? 0;
  const pages = totalOrderPages(total);
  const countOf = (index: number) => counts[index]?.count ?? 0;
  const tabLabel = BOARD_TABS.find((tab) => tab.value === params.status)?.label ?? "";

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10">
      <AutoRefresh />
      <h1 className="text-2xl font-semibold">Online orders</h1>
      <p className="mt-1 text-sm text-zinc-500">
        Orders placed on the website, newest first. Open an order to confirm or cancel it; the button on a row moves it
        one step on.
      </p>

      <nav aria-label="Order status" className="mt-6 flex flex-wrap gap-2">
        {BOARD_TABS.map((tab) => {
          const active = tab.value === params.status;
          // Counts follow the branch and search filters; "All" is the first count.
          const count = failed ? null : tab.value === "all" ? countOf(0) : countOf(1 + tabStatuses.indexOf(tab));
          return (
            <Link
              key={tab.value}
              href={boardHref(params, { status: tab.value })}
              aria-current={active ? "page" : undefined}
              className={buttonVariants({ variant: active ? "default" : "outline", size: "sm" })}
            >
              {tab.label}
              {count !== null && <span className="tabular-nums opacity-80">({count})</span>}
            </Link>
          );
        })}
      </nav>

      <form action="/admin/orders" method="get" className="mt-4 flex flex-wrap items-end gap-3">
        {params.status !== "pending" && <input type="hidden" name="status" value={params.status} />}
        <div className="space-y-1">
          <label htmlFor="board-branch" className="block text-sm text-zinc-500">
            Branch
          </label>
          <select
            id="board-branch"
            name="branch"
            defaultValue={params.branch ?? ""}
            className="h-9 rounded-md border bg-transparent px-3 text-sm"
          >
            <option value="">All my branches</option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="board-q" className="block text-sm text-zinc-500">
            Order number or phone
          </label>
          <input
            id="board-q"
            name="q"
            type="search"
            defaultValue={params.q}
            maxLength={BOARD_SEARCH_MAX}
            placeholder="WEB-2026-000123 or 0300…"
            className="h-9 w-64 max-w-full rounded-md border bg-transparent px-3 text-sm"
          />
        </div>
        <button type="submit" className={buttonVariants({ variant: "outline" })}>
          Search
        </button>
        {(params.branch || params.q) && (
          <Link href={boardHref(params, { branch: null, q: "" })} className={buttonVariants({ variant: "ghost" })}>
            Clear
          </Link>
        )}
      </form>
      {params.q && !search && (
        <p className="mt-2 text-sm text-zinc-500">
          Type an order number (WEB-2026-000123) or at least 4 digits of a phone number to search.
        </p>
      )}

      {failed && (
        <p role="alert" className="mt-6 text-sm text-red-600">
          Could not load orders.
        </p>
      )}

      {!failed && total === 0 && (
        <p className="mt-6 text-zinc-600 dark:text-zinc-400">
          {params.status === "all" ? "No orders" : `No ${tabLabel} orders`}
          {params.branch || search ? " match these filters." : " yet."}
        </p>
      )}

      {!failed && orders.length > 0 && (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b text-zinc-500">
              <tr>
                <th scope="col" className="py-2 pr-3 font-medium">Order</th>
                <th scope="col" className="py-2 pr-3 font-medium">Placed</th>
                <th scope="col" className="py-2 pr-3 font-medium">Customer</th>
                <th scope="col" className="py-2 pr-3 font-medium">Pickup / delivery</th>
                <th scope="col" className="py-2 pr-3 font-medium">Payment</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Total (Rs)</th>
                <th scope="col" className="py-2 pr-3 font-medium">Status</th>
                <th scope="col" className="py-2 font-medium">Next step</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {orders.map((order) => {
                const quick = quickNextAction(order, staff.role, staff.branchIds);
                const whatsapp = whatsappLink(order.customerPhone, order.number, order.status, trackUrl);
                return (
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
                      {whatsapp && (
                        <>
                          {" "}
                          <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="text-green-700 hover:underline dark:text-green-500">
                            WhatsApp
                          </a>
                        </>
                      )}
                    </td>
                    <td className="py-2 pr-3">
                      {order.fulfilment === "pickup" ? `Pickup: ${order.shopName ?? "unknown shop"}` : "Delivery"}
                    </td>
                    <td className="py-2 pr-3">
                      {paymentLabel(order.paymentMethod)}
                      {order.status === "pending" && order.paymentProofStatus === "submitted" && (
                        <span className="block text-xs font-medium text-amber-700 dark:text-amber-500">Slip to review</span>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatPaisa(order.totalPaisa)}</td>
                    <td className="py-2 pr-3">{statusLabel(order.status)}</td>
                    <td className="py-2">
                      {quick ? <QuickAction orderId={order.id} to={quick.to} label={quick.label} /> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!failed && total > 0 && orders.length === 0 && (
        <p className="mt-6 text-zinc-600 dark:text-zinc-400">Nothing on this page.</p>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-8 flex items-center justify-between gap-3">
          {params.page > 1 ? (
            <Link href={boardHref(params, { page: params.page - 1 })} className={buttonVariants({ variant: "outline" })}>
              Previous
            </Link>
          ) : (
            <span />
          )}
          <p className="text-sm text-zinc-500">
            Page {params.page} of {pages} · {ORDER_PAGE_SIZE} per page
          </p>
          {params.page < pages ? (
            <Link href={boardHref(params, { page: params.page + 1 })} className={buttonVariants({ variant: "outline" })}>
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
