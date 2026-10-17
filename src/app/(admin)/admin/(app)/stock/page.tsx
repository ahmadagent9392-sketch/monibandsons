import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { formatQuantity } from "@/lib/quantity";
import { createClient } from "@/lib/supabase/server";
import { listUserBranches } from "@/lib/stock/branches";
import { parseLowOnly, resolveBranch } from "@/lib/stock/view";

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
      <main className="mx-auto w-full max-w-4xl px-4 py-10">
        <h1 className="mb-4 text-2xl font-semibold">Stock</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          You are not linked to a branch yet. Ask the owner to assign one.
        </p>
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
    <main className="mx-auto w-full max-w-4xl px-4 py-10">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Stock</h1>
        {canWrite && (
          <div className="flex gap-2">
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
      </div>

      <form action="/admin/stock" className="mb-6 flex flex-wrap items-center gap-3">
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
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="low" value="1" defaultChecked={lowOnly} />
          Low stock only
        </label>
        <Button type="submit" variant="outline" size="sm">
          Show
        </Button>
      </form>

      {error && (
        <p role="alert" className="text-sm text-red-600">
          Could not load stock.
        </p>
      )}

      {!error && rows.length === 0 && (
        <p className="text-zinc-600 dark:text-zinc-400">
          {lowOnly
            ? "Nothing is low at this branch."
            : "No stock recorded at this branch yet."}
        </p>
      )}

      {rows.length > 0 && (
        <table className="w-full text-left text-sm">
          <thead className="border-b text-zinc-500">
            <tr>
              <th className="py-2 pr-4 font-medium">Product</th>
              <th className="py-2 pr-4 font-medium">Unit</th>
              <th className="py-2 pr-4 text-right font-medium">On hand</th>
              <th className="py-2 pr-4 text-right font-medium">Minimum</th>
              <th className="py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.product_id} className="border-b">
                <td className="py-2 pr-4">{r.product?.name ?? "—"}</td>
                <td className="py-2 pr-4">{r.product?.unit ?? "—"}</td>
                <td className="py-2 pr-4 text-right tabular-nums">{formatQuantity(r.on_hand)}</td>
                <td className="py-2 pr-4 text-right tabular-nums">
                  {r.min_quantity === null ? "—" : formatQuantity(r.min_quantity)}
                </td>
                <td className="py-2">
                  {r.is_low ? (
                    <span className="font-medium text-red-600">Low</span>
                  ) : (
                    <span className="text-zinc-500">OK</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
