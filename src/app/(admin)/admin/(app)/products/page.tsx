import Link from "next/link";
import { z } from "zod";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { productImageUrl } from "@/lib/catalog/images";
import { getPublicEnv } from "@/lib/env";
import { formatPaisa } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { setProductActive } from "./actions";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable } from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";
import { Badge } from "@/components/admin/status-badge";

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
    <main className="mx-auto w-full max-w-6xl p-4 lg:p-8">
      <PageHeader
        title="Products"
        actions={
          <>
            <Link href="/admin/products/new" className={buttonVariants()}>
              Add product
            </Link>
          </>
        }
      />

      <form action="/admin/products" className="mb-6 flex items-center gap-2 rounded-xl border bg-card p-3">
        <label htmlFor="category" className="text-sm text-muted-foreground">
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
        <p role="alert" className="text-sm text-destructive">
          Could not load products.
        </p>
      )}

      {products && products.length === 0 && (
        <EmptyState title={categoryFilter ? "No products in this category." : "No products yet."} />
      )}

      {products && products.length > 0 && (
        <DataTable>
          <table>
            <thead>
              <tr>
                <th>
                  <span className="sr-only">Image</span>
                </th>
                <th>Name</th>
                <th>Category</th>
                <th>Unit</th>
                <th className="text-right">Price (Rs)</th>
                <th>Status</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id}>
                  <td>
                    {p.image_path ? (
                      // Plain <img>: small admin thumbnail from the public bucket.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={productImageUrl(supabaseUrl, p.image_path)}
                        alt=""
                        className="h-10 w-10 rounded border object-cover"
                      />
                    ) : (
                      <div className="h-10 w-10 rounded border bg-muted" />
                    )}
                  </td>
                  <td>{p.name}</td>
                  <td>{categoryNames.get(p.category_id) ?? "—"}</td>
                  <td>{p.unit}</td>
                  <td className="text-right tabular-nums">
                    {formatPaisa(p.retail_price_paisa)}
                  </td>
                  <td>
<Badge tone={p.is_active ? "success" : "neutral"}>{p.is_active ? "Active" : "Deactivated"}</Badge>
</td>
                  <td className="flex gap-2">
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
        </DataTable>
      )}
    </main>
  );
}
