"use cache";

import "server-only";
import { cacheLife } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";
import { getPublicEnv } from "@/lib/env";
import {
  mapCategoryRows,
  mapProductRows,
  mapSearchRows,
  PAGE_SIZE,
  pageToOffset,
  type CatalogCategory,
  type CatalogProduct,
} from "@/lib/catalog/public";

// Cached reads for the public website (006 P3). A price, product or stock change
// can take up to about 5 minutes to show. Errors throw to the route's error.tsx;
// a failed read is never shown as "no products".

export async function getCategories(): Promise<CatalogCategory[]> {
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
  const { data, error } = await createPublicClient().rpc("catalog_categories");
  if (error) throw new Error(`catalog_categories failed: ${error.message}`);
  return mapCategoryRows(data);
}

export async function searchProducts(
  query: string | null,
  categorySlug: string | null,
  page: number,
): Promise<{ products: CatalogProduct[]; total: number }> {
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
  const { data, error } = await createPublicClient().rpc("catalog_search", {
    p_query: query,
    p_category_slug: categorySlug,
    p_limit: PAGE_SIZE,
    p_offset: pageToOffset(page),
  });
  if (error) throw new Error(`catalog_search failed: ${error.message}`);
  return mapSearchRows(data, getPublicEnv().NEXT_PUBLIC_SUPABASE_URL);
}

export async function getProduct(slug: string): Promise<CatalogProduct | null> {
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
  const { data, error } = await createPublicClient().rpc("catalog_product", { p_slug: slug });
  if (error) throw new Error(`catalog_product failed: ${error.message}`);
  return mapProductRows(data, getPublicEnv().NEXT_PUBLIC_SUPABASE_URL);
}
