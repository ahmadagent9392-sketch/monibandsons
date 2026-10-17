import { z } from "zod";
import { productImageUrl } from "@/lib/catalog/images";

// Pure helpers for the public catalogue (006). No I/O.

export const PAGE_SIZE = 24;
export const MAX_QUERY_LENGTH = 100;
// catalog_search allows offsets up to 100000.
export const MAX_PAGE = Math.floor(100000 / PAGE_SIZE) + 1;

export type CatalogParams = { query: string | null; page: number };

type RawParam = string | string[] | undefined;

const first = (value: RawParam) => (Array.isArray(value) ? value[0] : value);

/** `?q=` and `?page=` from the address bar. Junk falls back to "no search" and page 1. */
export function parseCatalogParams(raw: { q?: RawParam; page?: RawParam }): CatalogParams {
  const text = (first(raw.q) ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_QUERY_LENGTH).trim();

  const pageText = (first(raw.page) ?? "").trim();
  const page = /^[0-9]{1,5}$/.test(pageText) ? Number(pageText) : 1;

  return { query: text === "" ? null : text, page: page >= 1 && page <= MAX_PAGE ? page : 1 };
}

export function pageToOffset(page: number): number {
  return (page - 1) * PAGE_SIZE;
}

export function totalPages(total: number): number {
  return Math.max(1, Math.ceil(total / PAGE_SIZE));
}

/** The query string for a list page, leaving out defaults so URLs stay clean. */
export function listSearch(params: CatalogParams): string {
  const search = new URLSearchParams();
  if (params.query) search.set("q", params.query);
  if (params.page > 1) search.set("page", String(params.page));
  const text = search.toString();
  return text ? `?${text}` : "";
}

export type CatalogProduct = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  unit: string;
  pricePaisa: number;
  imageUrl: string | null;
  categorySlug: string;
  categoryName: string;
  inStock: boolean;
};

export type CatalogCategory = { id: string; slug: string; name: string; productCount: number };

const searchRow = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  unit: z.string(),
  retail_price_paisa: z.number().int().nonnegative(),
  image_path: z.string().nullable(),
  category_slug: z.string(),
  category_name: z.string(),
  in_stock: z.boolean(),
  total_count: z.coerce.number().int().nonnegative(),
});

const productRow = searchRow.omit({ total_count: true }).extend({
  description: z.string().nullable(),
});

const categoryRow = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  product_count: z.number().int().nonnegative(),
});

type ProductFields = Omit<z.infer<typeof productRow>, "description"> & {
  description?: string | null;
};

function toProduct(row: ProductFields, supabaseUrl: string): CatalogProduct {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description ?? null,
    unit: row.unit,
    pricePaisa: row.retail_price_paisa,
    imageUrl: row.image_path ? productImageUrl(supabaseUrl, row.image_path) : null,
    categorySlug: row.category_slug,
    categoryName: row.category_name,
    inStock: row.in_stock,
  };
}

/** Rows from `catalog_search` plus the total number of matches. Throws on an unexpected shape. */
export function mapSearchRows(
  rows: unknown,
  supabaseUrl: string,
): { products: CatalogProduct[]; total: number } {
  const parsed = z.array(searchRow).parse(rows ?? []);
  return {
    products: parsed.map((row) => toProduct(row, supabaseUrl)),
    total: parsed[0]?.total_count ?? 0,
  };
}

/** The single row from `catalog_product`, or null when there is none. */
export function mapProductRows(rows: unknown, supabaseUrl: string): CatalogProduct | null {
  const parsed = z.array(productRow).parse(rows ?? []);
  return parsed[0] ? toProduct(parsed[0], supabaseUrl) : null;
}

const featuredRow = searchRow.omit({ total_count: true });

/** Rows from `catalog_featured` (008), in the order the database gave them. */
export function mapFeaturedRows(rows: unknown, supabaseUrl: string): CatalogProduct[] {
  return z
    .array(featuredRow)
    .parse(rows ?? [])
    .map((row) => toProduct(row, supabaseUrl));
}

export function mapCategoryRows(rows: unknown): CatalogCategory[] {
  return z
    .array(categoryRow)
    .parse(rows ?? [])
    .map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      productCount: row.product_count,
    }));
}

/** Public base URL of the website, without a trailing slash. */
export function getSiteUrl(): string {
  const value = process.env.NEXT_PUBLIC_SITE_URL;
  if (!value) return "http://localhost:3000";
  return value.replace(/\/+$/, "");
}

/** schema.org Product data for Google. Price is PKR as a decimal string, built from integer paisa. */
export function buildProductJsonLd(product: CatalogProduct, siteUrl: string) {
  const rest = product.pricePaisa % 100;
  const price = `${(product.pricePaisa - rest) / 100}.${String(rest).padStart(2, "0")}`;
  const url = `${siteUrl}/products/${product.slug}`;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    ...(product.description ? { description: product.description } : {}),
    ...(product.imageUrl ? { image: product.imageUrl } : {}),
    category: product.categoryName,
    url,
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: "PKR",
      price,
      availability: product.inStock
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
    },
  };
}

/** Every public page of the catalogue for /sitemap.xml: the list, each category and each product. */
export function catalogSitemapPaths(
  categories: { slug: string }[],
  products: { slug: string }[],
): string[] {
  return [
    "/products",
    ...categories.map((category) => `/categories/${category.slug}`),
    ...products.map((product) => `/products/${product.slug}`),
  ];
}
