import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { formatPaisa } from "@/lib/money";
import { formatInvoiceDate, resolveInvoiceBranch } from "@/lib/sales/invoice";
import { listUserShops } from "@/lib/sales/branches";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable } from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";

const LIMIT = 100;

export default async function InvoicesPage({ searchParams }: PageProps<"/admin/pos/invoices">) {
  const staff = await requireSection("pos");
  const params = await searchParams;

  // Session client: RLS already limits the rows to the user's branches. The
  // shop list is narrowed the same way so the picker matches.
  const supabase = await createClient();
  const shops = await listUserShops(supabase, staff);
  const branchId = resolveInvoiceBranch(
    params.branch,
    shops.map((b) => b.id),
  );

  let query = supabase
    .from("invoices")
    .select("id, number, created_at, customer_name, total_paisa, branches ( name )")
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (branchId) query = query.eq("branch_id", branchId);
  const { data, error } = await query;
  const invoices = (data ?? []) as unknown as {
    id: string;
    number: string;
    created_at: string;
    customer_name: string | null;
    total_paisa: number;
    branches: { name: string } | null;
  }[];

  return (
    <main className="mx-auto w-full max-w-6xl p-4 lg:p-8">
      <PageHeader
        title="Invoices"
        actions={
          <>
            <Link href="/admin/pos" className={buttonVariants()}>
              New sale
            </Link>
          </>
        }
      />

      {shops.length > 1 && (
        <form action="/admin/pos/invoices" className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
          <label htmlFor="branch" className="text-sm text-muted-foreground">
            Branch
          </label>
          <select
            id="branch"
            name="branch"
            defaultValue={branchId ?? ""}
            className="h-9 rounded-md border bg-transparent px-3 text-sm"
          >
            <option value="">All my shops</option>
            {shops.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <Button type="submit" variant="outline" size="sm">
            Show
          </Button>
        </form>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          Could not load invoices.
        </p>
      )}

      {!error && invoices.length === 0 && (
        <EmptyState title="No invoices yet." />
      )}

      {invoices.length > 0 && (
        <DataTable>
          <table>
            <thead>
              <tr>
                <th>Number</th>
                <th>Date</th>
                <th>Branch</th>
                <th>Customer</th>
                <th className="text-right">Total (Rs)</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((i) => (
                <tr key={i.id}>
                  <td className="font-mono">
                    <Link href={`/admin/pos/invoices/${i.id}`} className="hover:underline">
                      {i.number}
                    </Link>
                  </td>
                  <td>{formatInvoiceDate(i.created_at)}</td>
                  <td>{i.branches?.name ?? "—"}</td>
                  <td>{i.customer_name ?? "—"}</td>
                  <td className="text-right tabular-nums">{formatPaisa(i.total_paisa)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTable>
      )}

      {invoices.length === LIMIT && (
        <p className="mt-4 text-sm text-muted-foreground">Showing the newest {LIMIT} invoices.</p>
      )}
    </main>
  );
}
