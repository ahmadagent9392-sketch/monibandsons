import type { MetadataRoute } from "next";
import { catalogSitemapPaths, getSiteUrl, MAX_PAGE } from "@/lib/catalog/public";
import { getCategories, searchProducts } from "@/lib/catalog/public-data";
import { sitePagePaths } from "@/lib/site/pages";

// The business website pages (007) plus every public product and category (006).
// Products are read page by page through the same cached function the list uses;
// the sitemap is regenerated with it.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const categories = await getCategories();

  const products: { slug: string }[] = [];
  for (let page = 1; page <= MAX_PAGE; page++) {
    const result = await searchProducts(null, null, page);
    products.push(...result.products);
    if (products.length >= result.total || result.products.length === 0) break;
  }

  const siteUrl = getSiteUrl();
  // The home page's canonical URL has no trailing slash, so the sitemap matches it.
  const toUrl = (path: string) => (path === "/" ? siteUrl : `${siteUrl}${path}`);

  return [...sitePagePaths(), ...catalogSitemapPaths(categories, products)].map((path) => ({
    url: toUrl(path),
  }));
}
