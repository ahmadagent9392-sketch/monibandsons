import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireRole } from "@/lib/auth/staff";
import { formatQuantity } from "@/lib/quantity";
import { listUserBranches } from "@/lib/stock/branches";
import { resolveBranch } from "@/lib/stock/view";
import { createClient } from "@/lib/supabase/server";
import { clearThreshold, setThreshold } from "../actions";
import { ThresholdRow } from "./threshold-row";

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
      <main className="mx-auto w-full max-w-4xl px-4 py-10">
        <h1 className="mb-4 text-2xl font-semibold">Low-stock minimums</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          You are not linked to a branch yet. Ask the owner to assign one.
        </p>
      </main>
    );
  }

  const { data: thresholds, error } = await supabase
    .from("stock_thresholds")
    .select("product_id, min_quantity")
    .eq("branch_id", branchId);
  const minByProduct = new Map((thresholds ?? []).map((t) => [t.product_id, t.min_quantity]));

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-10">
      <div className="mb-1 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Low-stock minimums</h1>
        <Link
          href={`/admin/stock?branch=${branchId}`}
          className={buttonVariants({ variant: "outline" })}
        >
          Back to stock
        </Link>
      </div>
      <p className="mb-6 text-sm text-zinc-600 dark:text-zinc-400">
        A product is marked Low when its stock is at or below its minimum. Leave a product without a
        minimum to never flag it.
      </p>

      <form action="/admin/stock/thresholds" className="mb-6 flex items-center gap-3">
        <label htmlFor="branch" className="text-sm text-zinc-500">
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
        <p role="alert" className="text-sm text-red-600">
          Could not load minimums.
        </p>
      )}

      {(products ?? []).length === 0 ? (
        <p className="text-zinc-600 dark:text-zinc-400">No active products yet.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="border-b text-zinc-500">
            <tr>
              <th className="py-2 pr-4 font-medium">Product</th>
              <th className="py-2 pr-4 font-medium">Unit</th>
              <th className="py-2 pr-4 font-medium">Minimum</th>
              <th className="py-2 font-medium">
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
      )}
    </main>
  );
}
