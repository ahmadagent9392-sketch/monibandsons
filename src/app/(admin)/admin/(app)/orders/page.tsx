import Link from "next/link";
import { redirect } from "next/navigation";
import { AutoRefresh } from "@/components/admin/auto-refresh";
import { DataTable } from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { Badge, OrderStatusBadge } from "@/components/admin/status-badge";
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
    <main className="mx-auto w-full max-w-6xl p-4 lg:p-8">
      <AutoRefresh />
      <PageHeader
        title="Online orders"
        description="Orders placed on the website, newest first. Open an order to confirm or cancel it; the button on a row moves it one step on."
      />

      <nav aria-label="Order status" className="flex flex-wrap gap-2">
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
          <label htmlFor="board-branch" className="block text-sm text-muted-foreground">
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
          <label htmlFor="board-q" className="block text-sm text-muted-foreground">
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
        <p className="mt-2 text-sm text-muted-foreground">
          Type an order number (WEB-2026-000123) or at least 4 digits of a phone number to search.
        </p>
      )}

      {failed && (
        <p role="alert" className="mt-6 text-sm text-destructive">
          Could not load orders.
        </p>
      )}

      {!failed && total === 0 && (
        <div className="mt-6">
          <EmptyState
            title={`${params.status === "all" ? "No orders" : `No ${tabLabel} orders`}${params.branch || search ? " match these filters." : " yet."}`}
          />
        </div>
      )}

      {!failed && orders.length > 0 && (
        <DataTable className="mt-6">
          <table className="min-w-[860px]">
            <thead>
              <tr>
                <th scope="col">Order</th>
                <th scope="col">Placed</th>
                <th scope="col">Customer</th>
                <th scope="col">Pickup / delivery</th>
                <th scope="col">Payment</th>
                <th scope="col" className="text-right">Total (Rs)</th>
                <th scope="col">Status</th>
                <th scope="col">Next step</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => {
                const quick = quickNextAction(order, staff.role, staff.branchIds);
                const whatsapp = whatsappLink(order.customerPhone, order.number, order.status, trackUrl);
                return (
                  <tr key={order.id}>
                    <td>
                      <Link href={`/admin/orders/${order.id}`} className="font-mono font-medium hover:underline">
                        {order.number}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap">{formatReceived(order.createdAt)}</td>
                    <td>
                      <span className="break-words">{order.customerName}</span>
                      <br />
                      <span className="text-muted-foreground">{order.customerPhone}</span>
                      {whatsapp && (
                        <>
                          {" "}
                          <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="text-green-700 hover:underline dark:text-green-500">
                            WhatsApp
                          </a>
                        </>
                      )}
                    </td>
                    <td>
                      {order.fulfilment === "pickup" ? `Pickup: ${order.shopName ?? "unknown shop"}` : "Delivery"}
                    </td>
                    <td>
                      {paymentLabel(order.paymentMethod)}
                      {order.status === "pending" && order.paymentProofStatus === "submitted" && (
                        <Badge tone="warning" className="mt-1 block w-fit">
                          Slip to review
                        </Badge>
                      )}
                    </td>
                    <td className="text-right tabular-nums">{formatPaisa(order.totalPaisa)}</td>
                    <td>
                      <OrderStatusBadge status={order.status} />
                    </td>
                    <td>
                      {quick ? <QuickAction orderId={order.id} to={quick.to} label={quick.label} /> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </DataTable>
      )}

      {!failed && total > 0 && orders.length === 0 && (
        <p className="mt-6 text-muted-foreground">Nothing on this page.</p>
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
          <p className="text-sm text-muted-foreground">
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
