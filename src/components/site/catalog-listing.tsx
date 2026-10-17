import Link from "next/link";
import { Pager } from "@/components/site/pager";
import { ProductCard } from "@/components/site/product-card";
import { searchProducts } from "@/lib/catalog/public-data";
import { parseCatalogParams } from "@/lib/catalog/public";

type RawSearchParams = Promise<{ q?: string | string[]; page?: string | string[] }>;

/**
 * The product grid, empty message and pager for /products and /categories/<slug>.
 * Reads the address-bar parameters, so callers wrap it in <Suspense>.
 */
export async function CatalogListing({
  basePath,
  categorySlug,
  searchParams,
}: {
  basePath: string;
  categorySlug: string | null;
  searchParams: RawSearchParams;
}) {
  const params = parseCatalogParams(await searchParams);
  const { products, total } = await searchProducts(params.query, categorySlug, params.page);

  return (
    <section aria-live="polite">
      {params.query && (
        <p className="mb-4 text-sm text-muted-foreground">
          {total} {total === 1 ? "result" : "results"} for &ldquo;{params.query}&rdquo;{" "}
          <Link href={basePath} className="underline">
            Clear search
          </Link>
        </p>
      )}

      {products.length === 0 ? (
        <p className="py-10 text-center text-muted-foreground">
          {params.page > 1 && total > 0 ? (
            <>
              There is nothing on this page.{" "}
              <Link href={basePath} className="underline">
                Back to the first page
              </Link>
            </>
          ) : params.query ? (
            "No products match your search."
          ) : (
            "No products yet."
          )}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </ul>
      )}

      <Pager basePath={basePath} params={params} total={total} />
    </section>
  );
}
