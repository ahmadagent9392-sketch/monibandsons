import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireRole } from "@/lib/auth/staff";
import { formatQuantity } from "@/lib/quantity";
import { listUserBranches } from "@/lib/stock/branches";
import { resolveBranch } from "@/lib/stock/view";
import { createClient } from "@/lib/supabase/server";
import { clearThreshold, setThreshold } from "../actions";
import { ThresholdRow } from "./threshold-row";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable } from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";

export default async function ThresholdsPage({
  searchParams,
}: PageProps<"/admin/stock/thresholds">) {
  const staff = await requireRole("owner", "branch_manager");
  const params = await searchParams;

  const supabase = await createClient();
  const [branches, { data: products }] = await Promise.all([
    listUserBranches(supabase, staff),
    supabase.from("products").select("id, name, unit").eq("is_active", true).order("name"),
  ]);
  const branchId = resolveBranch(
    params.branch,
    branches.map((b) => b.id),
  );

  if (!branchId) {
    return (
      <main className="mx-auto w-full max-w-6xl p-4 lg:p-8">
        <PageHeader title="Low-stock minimums" />
        <EmptyState title="You are not linked to a branch yet. Ask the owner to assign one." />
      </main>
    );
  }

  const { data: thresholds, error } = await supabase
    .from("stock_thresholds")
    .select("product_id, min_quantity")
    .eq("branch_id", branchId);
  const minByProduct = new Map((thresholds ?? []).map((t) => [t.product_id, t.min_quantity]));

  return (
    <main className="mx-auto w-full max-w-6xl p-4 lg:p-8">
      <PageHeader
        title="Low-stock minimums"
        description={
          <>
            A product is marked Low when its stock is at or below its minimum. Leave a product without a minimum to never flag it.
          </>
        }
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

      <form action="/admin/stock/thresholds" className="mb-6 flex items-center gap-3 rounded-xl border bg-card p-3">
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
        <Button type="submit" variant="outline" size="sm">
          Show
        </Button>
      </form>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          Could not load minimums.
        </p>
      )}

      {(products ?? []).length === 0 ? (
        <EmptyState title="No active products yet." />
      ) : (
        <DataTable>
          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th>Unit</th>
                <th>Minimum</th>
                <th>
                  <span className="sr-only">Clear</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {(products ?? []).map((p) => {
                const min = minByProduct.get(p.id);
                return (
                  <ThresholdRow
                    // Remount when the saved value changes so the input shows it.
                    key={`${branchId}:${p.id}:${min ?? "none"}`}
                    setAction={setThreshold}
                    clearAction={clearThreshold}
                    branchId={branchId}
                    productId={p.id}
                    name={p.name}
                    unit={p.unit}
                    current={min === undefined || min === null ? null : formatQuantity(min).replaceAll(",", "")}
                  />
                );
              })}
            </tbody>
          </table>
        </DataTable>
      )}
    </main>
  );
}
