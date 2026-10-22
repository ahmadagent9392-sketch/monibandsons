import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { formatQuantity } from "@/lib/quantity";
import { createClient } from "@/lib/supabase/server";
import { listUserBranches } from "@/lib/stock/branches";
import { parseLowOnly, resolveBranch } from "@/lib/stock/view";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable } from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";
import { Badge } from "@/components/admin/status-badge";

export default async function StockPage({ searchParams }: PageProps<"/admin/stock">) {
  const staff = await requireSection("stock");
  const params = await searchParams;

  // Session client: RLS already limits every query to the user's branches.
  // The branch list is narrowed the same way so the picker matches.
  const supabase = await createClient();
  const branches = await listUserBranches(supabase, staff);
  const canWrite = staff.role === "owner" || staff.role === "branch_manager";

  const branchId = resolveBranch(
    params.branch,
    branches.map((b) => b.id),
  );
  const lowOnly = parseLowOnly(params.low);

  if (!branchId) {
    return (
      <main className="mx-auto w-full max-w-6xl p-4 lg:p-8">
        <PageHeader title="Stock" />
        <EmptyState title="You are not linked to a branch yet. Ask the owner to assign one." />
      </main>
    );
  }

  let stockQuery = supabase
    .from("stock_on_hand")
    .select("product_id, on_hand, min_quantity, is_low")
    .eq("branch_id", branchId);
  if (lowOnly) stockQuery = stockQuery.eq("is_low", true);
  const { data: stock, error } = await stockQuery;

  const productIds = (stock ?? []).map((s) => s.product_id);
  const { data: products } = productIds.length
    ? await supabase.from("products").select("id, name, unit").in("id", productIds)
    : { data: [] };
  const productById = new Map((products ?? []).map((p) => [p.id, p]));

  const rows = (stock ?? [])
    .map((s) => ({ ...s, product: productById.get(s.product_id) }))
    .sort((x, y) => (x.product?.name ?? "").localeCompare(y.product?.name ?? ""));

  return (
    <main className="mx-auto w-full max-w-6xl p-4 lg:p-8">
      <PageHeader
        title="Stock"
        actions={
          <>
            {canWrite && (
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/admin/stock/movements?branch=${branchId}`}
                  className={buttonVariants({ variant: "outline" })}
                >
                  Movements
                </Link>
                <Link
                  href={`/admin/stock/thresholds?branch=${branchId}`}
                  className={buttonVariants({ variant: "outline" })}
                >
                  Minimums
                </Link>
                <Link
                  href={`/admin/stock/adjust?branch=${branchId}`}
                  className={buttonVariants({ variant: "outline" })}
                >
                  Adjust
                </Link>
                <Link href={`/admin/stock/receive?branch=${branchId}`} className={buttonVariants()}>
                  Receive stock
                </Link>
              </div>
            )}
          </>
        }
      />

      <form action="/admin/stock" className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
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
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="low" value="1" defaultChecked={lowOnly} />
          Low stock only
        </label>
        <Button type="submit" variant="outline" size="sm">
          Show
        </Button>
      </form>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          Could not load stock.
        </p>
      )}

      {!error && rows.length === 0 && (
        <EmptyState title={lowOnly
            ? "Nothing is low at this branch."
            : "No stock recorded at this branch yet."} />
      )}

      {rows.length > 0 && (
        <DataTable>
          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th>Unit</th>
                <th className="text-right">On hand</th>
                <th className="text-right">Minimum</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.product_id}>
                  <td>{r.product?.name ?? "—"}</td>
                  <td>{r.product?.unit ?? "—"}</td>
                  <td className="text-right tabular-nums">{formatQuantity(r.on_hand)}</td>
                  <td className="text-right tabular-nums">
                    {r.min_quantity === null ? "—" : formatQuantity(r.min_quantity)}
                  </td>
                  <td>
                    {r.is_low ? (
                      <Badge tone="danger">Low</Badge>
                    ) : (
                      <Badge tone="success">OK</Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTable>
      )}
    </main>
  );
}
