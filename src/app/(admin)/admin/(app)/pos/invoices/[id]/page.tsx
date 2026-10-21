import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { buttonVariants } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { formatPaisa } from "@/lib/money";
import { formatQuantity } from "@/lib/quantity";
import { formatInvoiceDate, loadInvoice } from "@/lib/sales/invoice";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable } from "@/components/admin/data-table";

export default async function InvoicePage({ params }: PageProps<"/admin/pos/invoices/[id]">) {
  await requireSection("pos");

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  // Session client: an invoice of another branch is simply not found.
  const supabase = await createClient();
  const invoice = await loadInvoice(supabase, id);
  if (!invoice) notFound();

  return (
    <main className="mx-auto w-full max-w-4xl p-4 lg:p-8">
      <PageHeader
        title={invoice.number}
        description={
          <>
            {invoice.branch.name} · {formatInvoiceDate(invoice.createdAt)}
          </>
        }
        actions={
          <>
            <Link
              href={`/admin/pos/invoices/${invoice.id}/receipt`}
              className={buttonVariants({ variant: "outline" })}
            >
              Print receipt
            </Link>
            {/* A file download, not a page: a plain link, not next/link. */}
            <a
              href={`/admin/pos/invoices/${invoice.id}/pdf`}
              download
              className={buttonVariants({ variant: "outline" })}
            >
              Download PDF
            </a>
            <Link href="/admin/pos" className={buttonVariants()}>
              New sale
            </Link>
          </>
        }
      />

      {(invoice.customerName || invoice.customerPhone) && (
        <p className="mb-6 text-sm">
          <span className="text-muted-foreground">Customer: </span>
          {[invoice.customerName, invoice.customerPhone].filter(Boolean).join(" · ")}
        </p>
      )}

      <DataTable>
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th className="text-right">Qty</th>
              <th className="text-right">Price</th>
              <th className="text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {invoice.lines.map((l) => (
              <tr key={l.id}>
                <td>{l.productName}</td>
                <td className="text-right tabular-nums">
                  {formatQuantity(l.quantity)} {l.unit}
                </td>
                <td className="text-right tabular-nums">{formatPaisa(l.unitPricePaisa)}</td>
                <td className="text-right tabular-nums">{formatPaisa(l.lineTotalPaisa)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DataTable>

      <dl className="mt-6 ml-auto w-full max-w-xs space-y-2 rounded-xl border bg-card p-4 text-sm">
        <div className="flex justify-between">
          <dt className="text-muted-foreground">Subtotal</dt>
          <dd className="tabular-nums">{formatPaisa(invoice.subtotalPaisa)}</dd>
        </div>
        {invoice.discountPaisa > 0 && (
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Discount</dt>
            <dd className="tabular-nums">−{formatPaisa(invoice.discountPaisa)}</dd>
          </div>
        )}
        <div className="flex justify-between text-lg font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums">Rs {formatPaisa(invoice.totalPaisa)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted-foreground">Cash received</dt>
          <dd className="tabular-nums">{formatPaisa(invoice.cashReceivedPaisa)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted-foreground">Change</dt>
          <dd className="tabular-nums">{formatPaisa(invoice.changePaisa)}</dd>
        </div>
      </dl>

      <p className="mt-8 text-sm">
        <Link href="/admin/pos/invoices" className="hover:underline">
          ← All invoices
        </Link>
      </p>
    </main>
  );
}
