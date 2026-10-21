import Link from "next/link";
import { z } from "zod";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireRole } from "@/lib/auth/staff";
import { formatQuantity } from "@/lib/quantity";
import { listUserBranches } from "@/lib/stock/branches";
import { resolveBranch } from "@/lib/stock/view";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable } from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";

const TYPE_LABELS: Record<string, string> = {
  purchase: "Received",
  sale: "Sale",
  adjustment: "Adjustment",
  online_order: "Online order",
  return: "Returned",
  transfer_out: "Transfer out",
  transfer_in: "Transfer in",
};

const LIMIT = 100;

const when = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Karachi",
});

export default async function MovementsPage({ searchParams }: PageProps<"/admin/stock/movements">) {
  const staff = await requireRole("owner", "branch_manager");
  const params = await searchParams;

  const supabase = await createClient();
  const [branches, { data: products }] = await Promise.all([
    listUserBranches(supabase, staff),
    supabase.from("products").select("id, name, unit").order("name"),
  ]);
  const branchId = resolveBranch(
    params.branch,
    branches.map((b) => b.id),
  );
  const parsedProduct = z.uuid().safeParse(params.product);
  const productFilter = parsedProduct.success ? parsedProduct.data : null;

  if (!branchId) {
    return (
      <main className="mx-auto w-full max-w-6xl p-4 lg:p-8">
        <PageHeader title="Stock movements" />
        <EmptyState title="You are not linked to a branch yet. Ask the owner to assign one." />
      </main>
    );
  }

  let query = supabase
    .from("stock_movements")
    .select("id, product_id, type, quantity, reason, reference, created_at")
    .eq("branch_id", branchId)
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (productFilter) query = query.eq("product_id", productFilter);
  const { data: movements, error } = await query;

  const productById = new Map((products ?? []).map((p) => [p.id, p]));

  return (
    <main className="mx-auto w-full max-w-6xl p-4 lg:p-8">
      <PageHeader
        title="Stock movements"
        actions={
          <>
            <Link
              href={`/admin/stock?branch=${branchId}`}
              className={buttonVariants({ variant: "outline" })}
            >
              Back to stock
            </Link>
          </>
        }
      />

      <form action="/admin/stock/movements" className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
        <label htmlFor="branch" className="text-sm text-muted-foreground">
          Branch
        </label>
        <select
          id="branch"
          name="branch"
          defaultValue={branchId}
          className="h-9 rounded-md border bg-transparent px-3 text-sm"
        >
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <label htmlFor="product" className="text-sm text-muted-foreground">
          Product
        </label>
        <select
          id="product"
          name="product"
          defaultValue={productFilter ?? ""}
          className="h-9 rounded-md border bg-transparent px-3 text-sm"
        >
          <option value="">All products</option>
          {(products ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline" size="sm">
          Show
        </Button>
      </form>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          Could not load movements.
        </p>
      )}

      {!error && movements && movements.length === 0 && (
        <EmptyState title="No movements recorded yet." />
      )}

      {movements && movements.length > 0 && (
        <>
          <DataTable>
            <table>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Product</th>
                  <th>Type</th>
                  <th className="text-right">Quantity</th>
                  <th>Reason / reference</th>
                </tr>
              </thead>
              <tbody>
                {movements.map((m) => {
                  const product = productById.get(m.product_id);
                  const quantity = formatQuantity(m.quantity);
                  return (
                    <tr key={m.id}>
                      <td className="whitespace-nowrap">{when.format(new Date(m.created_at))}</td>
                      <td>{product?.name ?? "—"}</td>
                      <td>{TYPE_LABELS[m.type] ?? m.type}</td>
                      <td className="text-right tabular-nums">
                        {Number(m.quantity) < 0 ? quantity : `+${quantity}`}
                        {product ? ` ${product.unit}` : ""}
                      </td>
                      <td>{m.reason ?? m.reference ?? "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </DataTable>
          {movements.length === LIMIT && (
            <p className="mt-3 text-sm text-muted-foreground">
              Showing the latest {LIMIT}. Pick a product to narrow it down.
            </p>
          )}
        </>
      )}
    </main>
  );
}
