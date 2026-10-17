import type { Metadata } from "next";
import { Suspense } from "react";
import { CatalogListing } from "@/components/site/catalog-listing";
import { CategoryNav } from "@/components/site/category-nav";
import { getSiteUrl } from "@/lib/catalog/public";

export const metadata: Metadata = {
  title: "Products",
  description: "Browse the products of Munzir and Sons, with prices and availability.",
  // Search and page parameters never change the canonical address.
  alternates: { canonical: `${getSiteUrl()}/products` },
};

export default function ProductsPage({ searchParams }: PageProps<"/products">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-semibold">Products</h1>
      <Suspense fallback={<p className="mb-6 text-sm text-muted-foreground">Loading categories...</p>}>
        <CategoryNav activeSlug={null} />
      </Suspense>
      <Suspense fallback={<p className="py-10 text-center text-muted-foreground">Loading products...</p>}>
        <CatalogListing basePath="/products" categorySlug={null} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
