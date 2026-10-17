import Link from "next/link";
import { z } from "zod";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { productImageUrl } from "@/lib/catalog/images";
import { getPublicEnv } from "@/lib/env";
import { formatPaisa } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { setProductActive } from "./actions";

export default async function ProductsPage({ searchParams }: PageProps<"/admin/products">) {
  await requireSection("products");

  // Only a well-formed category id is used as a filter; anything else shows all.
  const { category } = await searchParams;
  const parsedCategory = z.uuid().safeParse(category);
  const categoryFilter = parsedCategory.success ? parsedCategory.data : null;

  // Session client: RLS decides what is returned.
  const supabase = await createClient();
  let query = supabase
    .from("products")
    .select("id, name, category_id, unit, retail_price_paisa, is_active, image_path")
    .order("name");
  if (categoryFilter) query = query.eq("category_id", categoryFilter);

  const [{ data: products, error }, { data: categories }] = await Promise.all([
    query,
    supabase.from("categories").select("id, name").order("name"),
  ]);

  const categoryNames = new Map((categories ?? []).map((c) => [c.id, c.name]));
  const supabaseUrl = getPublicEnv().NEXT_PUBLIC_SUPABASE_URL;

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-10">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Products</h1>
        <Link href="/admin/products/new" className={buttonVariants()}>
          Add product
        </Link>
      </div>

      <form action="/admin/products" className="mb-6 flex items-center gap-2">
        <label htmlFor="category" className="text-sm text-zinc-500">
          Category
        </label>
        <select
          id="category"
          name="category"
          defaultValue={categoryFilter ?? ""}
          className="h-9 rounded-md border bg-transparent px-3 text-sm"
        >
          <option value="">All categories</option>
          {(categories ?? []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <Button type="submit" variant="outline" size="sm">
          Filter
        </Button>
      </form>

      {error && (
        <p role="alert" className="text-sm text-red-600">
          Could not load products.
        </p>
      )}

      {products && products.length === 0 && (
        <p className="text-zinc-600 dark:text-zinc-400">
          {categoryFilter ? "No products in this category." : "No products yet."}
        </p>
      )}

      {products && products.length > 0 && (
        <table className="w-full text-left text-sm">
          <thead className="border-b text-zinc-500">
            <tr>
              <th className="py-2 pr-4 font-medium">
                <span className="sr-only">Image</span>
              </th>
              <th className="py-2 pr-4 font-medium">Name</th>
              <th className="py-2 pr-4 font-medium">Category</th>
              <th className="py-2 pr-4 font-medium">Unit</th>
              <th className="py-2 pr-4 text-right font-medium">Price (Rs)</th>
              <th className="py-2 pr-4 font-medium">Status</th>
              <th className="py-2 font-medium">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id} className="border-b">
                <td className="py-2 pr-4">
                  {p.image_path ? (
                    // Plain <img>: small admin thumbnail from the public bucket.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={productImageUrl(supabaseUrl, p.image_path)}
                      alt=""
                      className="h-10 w-10 rounded border object-cover"
                    />
                  ) : (
                    <div className="h-10 w-10 rounded border bg-zinc-100 dark:bg-zinc-800" />
                  )}
                </td>
                <td className="py-2 pr-4">{p.name}</td>
                <td className="py-2 pr-4">{categoryNames.get(p.category_id) ?? "—"}</td>
                <td className="py-2 pr-4">{p.unit}</td>
                <td className="py-2 pr-4 text-right tabular-nums">
                  {formatPaisa(p.retail_price_paisa)}
                </td>
                <td className="py-2 pr-4">{p.is_active ? "Active" : "Deactivated"}</td>
                <td className="flex gap-2 py-2">
                  <Link
                    href={`/admin/products/${p.id}/edit`}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    Edit
                  </Link>
                  <form action={setProductActive}>
                    <input type="hidden" name="id" value={p.id} />
                    <input type="hidden" name="active" value={p.is_active ? "false" : "true"} />
                    <Button type="submit" variant="outline" size="sm">
                      {p.is_active ? "Deactivate" : "Reactivate"}
                    </Button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
