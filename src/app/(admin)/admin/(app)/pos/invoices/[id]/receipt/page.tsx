import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PrintButton } from "@/components/print-button";
import { buttonVariants } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { formatPaisa } from "@/lib/money";
import { formatQuantity } from "@/lib/quantity";
import { formatInvoiceDate, loadInvoice } from "@/lib/sales/invoice";
import { createClient } from "@/lib/supabase/server";

// 80 mm thermal receipt (004 D4), printed from the browser. The app header and
// navigation are print:hidden in the staff layout; the toolbar below is too.
export default async function ReceiptPage({
  params,
}: PageProps<"/admin/pos/invoices/[id]/receipt">) {
  await requireSection("pos");

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const supabase = await createClient();
  const invoice = await loadInvoice(supabase, id);
  if (!invoice) notFound();

  return (
    <main className="mx-auto w-full px-4 py-6 print:p-0">
      <style>{`@page { size: 80mm auto; margin: 0; }`}</style>

      <div className="mx-auto mb-4 flex max-w-xs gap-2 print:hidden">
        <PrintButton />
        <Link
          href={`/admin/pos/invoices/${invoice.id}`}
          className={buttonVariants({ variant: "outline" })}
        >
          Back to invoice
        </Link>
      </div>

      {/* Always black on white, whatever the screen theme: it is going to paper. */}
      <article
        aria-label={`Receipt ${invoice.number}`}
        className="mx-auto w-[72mm] bg-white p-1 font-mono text-[11px] leading-tight text-black shadow print:shadow-none"
      >
        <header className="text-center">
          <h1 className="text-sm font-bold">Munzir and Sons</h1>
          <p>{invoice.branch.name}</p>
          {invoice.branch.address && <p>{invoice.branch.address}</p>}
          {invoice.branch.phone && <p>Tel: {invoice.branch.phone}</p>}
        </header>

        <div className="my-2 border-y border-dashed border-black py-1">
          <p>No: {invoice.number}</p>
          <p>{formatInvoiceDate(invoice.createdAt)}</p>
          {invoice.customerName && <p>Customer: {invoice.customerName}</p>}
          {invoice.customerPhone && <p>Phone: {invoice.customerPhone}</p>}
        </div>

        <ul className="space-y-1">
          {invoice.lines.map((l) => (
            <li key={l.id}>
              <p>{l.productName}</p>
              <p className="flex justify-between">
                <span>
                  {formatQuantity(l.quantity)} {l.unit} x {formatPaisa(l.unitPricePaisa)}
                </span>
                <span>{formatPaisa(l.lineTotalPaisa)}</span>
              </p>
            </li>
          ))}
        </ul>

        <dl className="mt-2 space-y-0.5 border-t border-dashed border-black pt-1">
          <div className="flex justify-between">
            <dt>Subtotal</dt>
            <dd>{formatPaisa(invoice.subtotalPaisa)}</dd>
          </div>
          {invoice.discountPaisa > 0 && (
            <div className="flex justify-between">
              <dt>Discount</dt>
              <dd>-{formatPaisa(invoice.discountPaisa)}</dd>
            </div>
          )}
          <div className="flex justify-between text-sm font-bold">
            <dt>TOTAL (Rs)</dt>
            <dd>{formatPaisa(invoice.totalPaisa)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Cash</dt>
            <dd>{formatPaisa(invoice.cashReceivedPaisa)}</dd>
          </div>
          <div className="flex justify-between">
            <dt>Change</dt>
            <dd>{formatPaisa(invoice.changePaisa)}</dd>
          </div>
        </dl>

        <p className="mt-3 text-center">Thank you!</p>
      </article>
    </main>
  );
}
