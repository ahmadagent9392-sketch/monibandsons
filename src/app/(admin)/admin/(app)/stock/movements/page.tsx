import Link from "next/link";
import { z } from "zod";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireRole } from "@/lib/auth/staff";
import { formatQuantity } from "@/lib/quantity";
import { listUserBranches } from "@/lib/stock/branches";
import { resolveBranch } from "@/lib/stock/view";
import { createClient } from "@/lib/supabase/server";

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
      <main className="mx-auto w-full max-w-4xl px-4 py-10">
        <h1 className="mb-4 text-2xl font-semibold">Stock movements</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          You are not linked to a branch yet. Ask the owner to assign one.
        </p>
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
    <main className="mx-auto w-full max-w-4xl px-4 py-10">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Stock movements</h1>
        <Link
          href={`/admin/stock?branch=${branchId}`}
          className={buttonVariants({ variant: "outline" })}
        >
          Back to stock
        </Link>
      </div>

      <form action="/admin/stock/movements" className="mb-6 flex flex-wrap items-center gap-3">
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
        <label htmlFor="product" className="text-sm text-zinc-500">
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
        <p role="alert" className="text-sm text-red-600">
          Could not load movements.
        </p>
      )}

      {!error && movements && movements.length === 0 && (
        <p className="text-zinc-600 dark:text-zinc-400">No movements recorded yet.</p>
      )}

      {movements && movements.length > 0 && (
        <>
          <table className="w-full text-left text-sm">
            <thead className="border-b text-zinc-500">
              <tr>
                <th className="py-2 pr-4 font-medium">When</th>
                <th className="py-2 pr-4 font-medium">Product</th>
                <th className="py-2 pr-4 font-medium">Type</th>
                <th className="py-2 pr-4 text-right font-medium">Quantity</th>
                <th className="py-2 font-medium">Reason / reference</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((m) => {
                const product = productById.get(m.product_id);
                const quantity = formatQuantity(m.quantity);
                return (
                  <tr key={m.id} className="border-b">
                    <td className="py-2 pr-4 whitespace-nowrap">{when.format(new Date(m.created_at))}</td>
                    <td className="py-2 pr-4">{product?.name ?? "—"}</td>
                    <td className="py-2 pr-4">{TYPE_LABELS[m.type] ?? m.type}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">
                      {Number(m.quantity) < 0 ? quantity : `+${quantity}`}
                      {product ? ` ${product.unit}` : ""}
                    </td>
                    <td className="py-2">{m.reason ?? m.reference ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {movements.length === LIMIT && (
            <p className="mt-3 text-sm text-zinc-500">
              Showing the latest {LIMIT}. Pick a product to narrow it down.
            </p>
          )}
        </>
      )}
    </main>
  );
}
