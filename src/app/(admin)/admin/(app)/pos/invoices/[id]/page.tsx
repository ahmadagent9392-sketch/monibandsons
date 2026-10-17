import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { buttonVariants } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { formatPaisa } from "@/lib/money";
import { formatQuantity } from "@/lib/quantity";
import { formatInvoiceDate, loadInvoice } from "@/lib/sales/invoice";
import { createClient } from "@/lib/supabase/server";

export default async function InvoicePage({ params }: PageProps<"/admin/pos/invoices/[id]">) {
  await requireSection("pos");

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  // Session client: an invoice of another branch is simply not found.
  const supabase = await createClient();
  const invoice = await loadInvoice(supabase, id);
  if (!invoice) notFound();

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-mono text-2xl font-semibold">{invoice.number}</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {invoice.branch.name} · {formatInvoiceDate(invoice.createdAt)}
          </p>
        </div>
        <div className="flex gap-2">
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
        </div>
      </div>

      {(invoice.customerName || invoice.customerPhone) && (
        <p className="mb-6 text-sm">
          <span className="text-zinc-500">Customer: </span>
          {[invoice.customerName, invoice.customerPhone].filter(Boolean).join(" · ")}
        </p>
      )}

      <table className="w-full text-left text-sm">
        <thead className="border-b text-zinc-500">
          <tr>
            <th className="py-2 pr-4 font-medium">Product</th>
            <th className="py-2 pr-4 text-right font-medium">Qty</th>
            <th className="py-2 pr-4 text-right font-medium">Price</th>
            <th className="py-2 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          {invoice.lines.map((l) => (
            <tr key={l.id} className="border-b">
              <td className="py-2 pr-4">{l.productName}</td>
              <td className="py-2 pr-4 text-right tabular-nums">
                {formatQuantity(l.quantity)} {l.unit}
              </td>
              <td className="py-2 pr-4 text-right tabular-nums">{formatPaisa(l.unitPricePaisa)}</td>
              <td className="py-2 text-right tabular-nums">{formatPaisa(l.lineTotalPaisa)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="mt-6 ml-auto w-full max-w-xs space-y-1 text-sm">
        <div className="flex justify-between">
          <dt className="text-zinc-500">Subtotal</dt>
          <dd className="tabular-nums">{formatPaisa(invoice.subtotalPaisa)}</dd>
        </div>
        {invoice.discountPaisa > 0 && (
          <div className="flex justify-between">
            <dt className="text-zinc-500">Discount</dt>
            <dd className="tabular-nums">−{formatPaisa(invoice.discountPaisa)}</dd>
          </div>
        )}
        <div className="flex justify-between text-lg font-semibold">
          <dt>Total</dt>
          <dd className="tabular-nums">Rs {formatPaisa(invoice.totalPaisa)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-zinc-500">Cash received</dt>
          <dd className="tabular-nums">{formatPaisa(invoice.cashReceivedPaisa)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-zinc-500">Change</dt>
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
