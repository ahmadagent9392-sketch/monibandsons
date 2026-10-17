import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CatalogListing } from "@/components/site/catalog-listing";
import { CategoryNav } from "@/components/site/category-nav";
import { SearchForm } from "@/components/site/search-form";
import { getSiteUrl } from "@/lib/catalog/public";
import { getCategories } from "@/lib/catalog/public-data";

// Categories known at build time are prerendered. Others are checked per request:
// an unknown slug, an inactive category or one without public products is a 404.
export async function generateStaticParams() {
  const categories = await getCategories();
  return categories.map((category) => ({ slug: category.slug }));
}

async function findCategory(slug: string) {
  return (await getCategories()).find((category) => category.slug === slug) ?? null;
}

export async function generateMetadata({ params }: PageProps<"/categories/[slug]">): Promise<Metadata> {
  const category = await findCategory((await params).slug);
  if (!category) return {};
  return {
    title: category.name,
    description: `Browse ${category.name} products from Munzir and Sons, with prices and availability.`,
    // Search and page parameters never change the canonical address.
    alternates: { canonical: `${getSiteUrl()}/categories/${category.slug}` },
  };
}

export default async function CategoryPage({ params, searchParams }: PageProps<"/categories/[slug]">) {
  const { slug } = await params;
  const category = await findCategory(slug);
  if (!category) notFound();

  const basePath = `/categories/${category.slug}`;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <h1 className="mb-6 text-2xl font-semibold">{category.name}</h1>
      <Suspense fallback={<p className="mb-6 text-sm text-muted-foreground">Loading categories...</p>}>
        <CategoryNav activeSlug={category.slug} />
      </Suspense>
      <SearchForm
        action={basePath}
        label={`Search in ${category.name}`}
        className="mb-6 max-w-md"
      />
      <Suspense fallback={<p className="py-10 text-center text-muted-foreground">Loading products...</p>}>
        <CatalogListing basePath={basePath} categorySlug={category.slug} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
