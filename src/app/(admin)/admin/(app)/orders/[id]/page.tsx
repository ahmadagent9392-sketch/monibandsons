import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { buttonVariants } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { formatPaisa } from "@/lib/money";
import {
  ADMIN_ORDER_DETAIL_COLUMNS,
  fulfilmentLabel,
  mapAdminOrderDetail,
  mapBranchChoices,
  nextActions,
  paymentLabel,
  statusLabel,
  type BranchChoice,
} from "@/lib/orders/order";
import { formatReceived } from "@/lib/site/inquiries-admin";
import { telLink } from "@/lib/site/links";
import { createClient } from "@/lib/supabase/server";
import { OrderActions } from "./order-actions";

// One online order with its status buttons (010). Session client: an order this
// person may not see (009 P8) is simply not found. Customer text is shown as
// plain text only.
export default async function OrderPage({ params }: PageProps<"/admin/orders/[id]">) {
  const staff = await requireSection("orders");

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const supabase = await createClient();
  const { data, error } = await supabase.from("orders").select(ADMIN_ORDER_DETAIL_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error("Could not load the order");
  const order = mapAdminOrderDetail(data);
  if (!order) notFound();

  const tel = telLink(order.customerPhone);

  // Buttons are a convenience; change_order_status decides (010 P2). The branch
  // list is read only when a delivery Confirm needs it.
  const actions = nextActions(order, staff.role, staff.branchIds);
  let branches: BranchChoice[] = [];
  if (actions.some((action) => action.needsBranch)) {
    const { data: branchRows, error: branchError } = await supabase
      .from("branches")
      .select("id, name, is_active")
      .eq("is_active", true);
    if (branchError) throw new Error("Could not load the branches");
    branches = mapBranchChoices(branchRows, staff.role, staff.branchIds);
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-mono text-2xl font-semibold">{order.number}</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Placed {formatReceived(order.createdAt)} · {statusLabel(order.status)}
          </p>
        </div>
        <Link href="/admin/orders" className={buttonVariants({ variant: "outline" })}>
          All orders
        </Link>
      </div>

      <dl className="grid gap-x-6 gap-y-3 rounded-lg border p-4 text-sm sm:grid-cols-[10rem_1fr]">
        <dt className="text-zinc-500">Customer</dt>
        <dd className="break-words">{order.customerName}</dd>
        <dt className="text-zinc-500">Phone</dt>
        <dd>
          {tel ? (
            <a href={tel} className="hover:underline">
              {order.customerPhone}
            </a>
          ) : (
            order.customerPhone
          )}
        </dd>
        {order.customerEmail && (
          <>
            <dt className="text-zinc-500">Email</dt>
            <dd className="break-words">
              <a href={`mailto:${order.customerEmail}`} className="hover:underline">
                {order.customerEmail}
              </a>
            </dd>
          </>
        )}
        <dt className="text-zinc-500">{fulfilmentLabel(order.fulfilment)}</dt>
        <dd className="whitespace-pre-wrap break-words">
          {order.fulfilment === "pickup"
            ? (order.shopName ?? "Unknown shop")
            : (order.deliveryAddress ?? "")}
          {order.fulfilment === "delivery" && (
            <span className="mt-1 block text-xs text-zinc-500">
              {order.shopName ? `Fulfilled from ${order.shopName}.` : "No branch assigned yet."}
            </span>
          )}
        </dd>
        <dt className="text-zinc-500">Payment</dt>
        <dd>{paymentLabel(order.paymentMethod)}</dd>
        {order.note && (
          <>
            <dt className="text-zinc-500">Customer note</dt>
            <dd className="whitespace-pre-wrap break-words">{order.note}</dd>
          </>
        )}
      </dl>

      <OrderActions orderId={order.id} status={order.status} actions={actions} branches={branches} />

      <h2 className="mt-8 mb-3 font-semibold">Products</h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-left text-sm">
          <thead className="border-b text-zinc-500">
            <tr>
              <th scope="col" className="py-2 pr-3 font-medium">Product</th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">Price (Rs)</th>
              <th scope="col" className="py-2 pr-3 text-right font-medium">Qty</th>
              <th scope="col" className="py-2 text-right font-medium">Line total (Rs)</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {order.items.map((item) => (
              <tr key={item.productId}>
                <td className="py-2 pr-3 break-words">{item.productName}</td>
                <td className="py-2 pr-3 text-right tabular-nums">
                  {formatPaisa(item.unitPricePaisa)} / {item.unit}
                </td>
                <td className="py-2 pr-3 text-right tabular-nums">{item.quantity}</td>
                <td className="py-2 text-right tabular-nums">{formatPaisa(item.lineTotalPaisa)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t font-semibold">
              <td className="py-2 pr-3" colSpan={3}>
                Total
              </td>
              <td className="py-2 text-right tabular-nums">{formatPaisa(order.totalPaisa)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="mt-2 text-xs text-zinc-500">Prices as they were when the order was placed. No delivery fee is included.</p>

      <h2 className="mt-8 mb-3 font-semibold">Status history</h2>
      <ol className="space-y-1 text-sm">
        {order.history.map((entry, index) => (
          <li key={index}>
            {formatReceived(entry.createdAt)}:{" "}
            {entry.fromStatus ? `${statusLabel(entry.fromStatus)} → ` : "Placed as "}
            {statusLabel(entry.toStatus)}
            {entry.reason && <span className="text-zinc-500"> ({entry.reason})</span>}
          </li>
        ))}
      </ol>
    </main>
  );
}
