import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { DataTable } from "@/components/admin/data-table";
import { PageHeader } from "@/components/admin/page-header";
import { Panel } from "@/components/admin/panel";
import { OrderStatusBadge } from "@/components/admin/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { getSiteUrl } from "@/lib/catalog/public";
import { formatPaisa } from "@/lib/money";
import { whatsappLink } from "@/lib/orders/board";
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
import { mapPaymentProofs, PAYMENT_PROOF_COLUMNS, slipPermissions } from "@/lib/orders/slip";
import { OrderActions } from "./order-actions";
import { SlipReview, type ProofView } from "./slip-review";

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
  const trackUrl = `${getSiteUrl()}/track`;
  const whatsapp = whatsappLink(order.customerPhone, order.number, order.status, trackUrl);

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

  // Payment slips of a bank-transfer order (011). Rows and files are read with the
  // viewer's own session, so RLS and the storage policy decide; links last 5 minutes.
  const slip = slipPermissions(order, staff.role, staff.branchIds);
  let proofViews: ProofView[] = [];
  if (slip.canView) {
    const { data: proofRows, error: proofError } = await supabase
      .from("payment_proofs")
      .select(PAYMENT_PROOF_COLUMNS)
      .eq("order_id", order.id);
    if (proofError) throw new Error("Could not load the payment slips");
    const proofs = mapPaymentProofs(proofRows);
    const urls = new Map<string, string>();
    if (proofs.length > 0) {
      const { data: signed } = await supabase.storage
        .from("payment-slips")
        .createSignedUrls(proofs.map((proof) => proof.storagePath), 300);
      for (const item of signed ?? []) if (item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
    }
    proofViews = proofs.map((proof) => ({
      ...proof,
      url: urls.get(proof.storagePath) ?? null,
      receivedAt: formatReceived(proof.createdAt),
      decidedAt: proof.reviewedAt ? formatReceived(proof.reviewedAt) : null,
    }));
  }

  return (
    <main className="mx-auto w-full max-w-6xl p-4 lg:p-8">
      <PageHeader
        title={order.number}
        description={
          <>
            Placed {formatReceived(order.createdAt)} · <OrderStatusBadge status={order.status} />
          </>
        }
        actions={
          <Link href="/admin/orders" className={buttonVariants({ variant: "outline" })}>
            All orders
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Panel title="Customer and delivery">
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[10rem_1fr]">
              <dt className="text-muted-foreground">Customer</dt>
              <dd className="break-words">{order.customerName}</dd>
              <dt className="text-muted-foreground">Phone</dt>
              <dd>
                {tel ? (
                  <a href={tel} className="hover:underline">
                    {order.customerPhone}
                  </a>
                ) : (
                  order.customerPhone
                )}
                {whatsapp && (
                  <>
                    {" · "}
                    <a
                      href={whatsapp}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-green-700 hover:underline dark:text-green-500"
                    >
                      WhatsApp
                    </a>
                  </>
                )}
              </dd>
              {order.customerEmail && (
                <>
                  <dt className="text-muted-foreground">Email</dt>
                  <dd className="break-words">
                    <a href={`mailto:${order.customerEmail}`} className="hover:underline">
                      {order.customerEmail}
                    </a>
                  </dd>
                </>
              )}
              <dt className="text-muted-foreground">{fulfilmentLabel(order.fulfilment)}</dt>
              <dd className="whitespace-pre-wrap break-words">
                {order.fulfilment === "pickup"
                  ? (order.shopName ?? "Unknown shop")
                  : (order.deliveryAddress ?? "")}
                {order.fulfilment === "delivery" && (
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {order.shopName ? `Fulfilled from ${order.shopName}.` : "No branch assigned yet."}
                  </span>
                )}
              </dd>
              <dt className="text-muted-foreground">Payment</dt>
              <dd>{paymentLabel(order.paymentMethod)}</dd>
              {order.note && (
                <>
                  <dt className="text-muted-foreground">Customer note</dt>
                  <dd className="whitespace-pre-wrap break-words">{order.note}</dd>
                </>
              )}
            </dl>
          </Panel>

          <Panel
            title="Products"
            description="Prices as they were when the order was placed. No delivery fee is included."
            flush
          >
            <DataTable bare>
              <table className="min-w-[480px]">
                <thead>
                  <tr>
                    <th scope="col">Product</th>
                    <th scope="col" className="text-right">Price (Rs)</th>
                    <th scope="col" className="text-right">Qty</th>
                    <th scope="col" className="text-right">Line total (Rs)</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((item) => (
                    <tr key={item.productId}>
                      <td className="break-words">{item.productName}</td>
                      <td className="text-right tabular-nums">
                        {formatPaisa(item.unitPricePaisa)} / {item.unit}
                      </td>
                      <td className="text-right tabular-nums">{item.quantity}</td>
                      <td className="text-right tabular-nums">{formatPaisa(item.lineTotalPaisa)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="font-semibold">
                    <td colSpan={3}>Total</td>
                    <td className="text-right tabular-nums">{formatPaisa(order.totalPaisa)}</td>
                  </tr>
                </tfoot>
              </table>
            </DataTable>
          </Panel>

          <Panel title="Status history">
            <ol className="space-y-3 text-sm">
              {order.history.map((entry, index) => (
                <li key={index} className="flex gap-3">
                  <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-chart-1" />
                  <span>
                    {formatReceived(entry.createdAt)}:{" "}
                    {entry.fromStatus ? `${statusLabel(entry.fromStatus)} → ` : "Placed as "}
                    {statusLabel(entry.toStatus)}
                    {entry.reason && <span className="text-muted-foreground"> ({entry.reason})</span>}
                  </span>
                </li>
              ))}
            </ol>
          </Panel>
        </div>

        <aside className="min-w-0 space-y-6">
          {slip.canView && (
            <SlipReview
              orderId={order.id}
              proofs={proofViews}
              canReview={slip.canReview}
              awaiting={order.status === "pending"}
            />
          )}

          <OrderActions orderId={order.id} status={order.status} actions={actions} branches={branches} />
        </aside>
      </div>
    </main>
  );
}
