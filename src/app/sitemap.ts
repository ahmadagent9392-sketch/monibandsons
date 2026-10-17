import type { MetadataRoute } from "next";
import { catalogSitemapPaths, getSiteUrl, MAX_PAGE } from "@/lib/catalog/public";
import { getCategories, searchProducts } from "@/lib/catalog/public-data";

// Every public product and category (006). Products are read page by page through
// the same cached function the list uses; the sitemap is regenerated with it.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const categories = await getCategories();

  const products: { slug: string }[] = [];
  for (let page = 1; page <= MAX_PAGE; page++) {
    const result = await searchProducts(null, null, page);
    products.push(...result.products);
    if (products.length >= result.total || result.products.length === 0) break;
  }

  const siteUrl = getSiteUrl();
  return catalogSitemapPaths(categories, products).map((path) => ({ url: `${siteUrl}${path}` }));
}
