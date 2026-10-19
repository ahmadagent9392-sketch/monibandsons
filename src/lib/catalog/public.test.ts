import { describe, expect, it } from "vitest";
import {
  buildProductJsonLd,
  catalogSitemapPaths,
  getSiteUrl,
  listSearch,
  MAX_PAGE,
  mapCategoryRows,
  mapFeaturedRows,
  mapProductRows,
  mapSearchRows,
  PAGE_SIZE,
  pageToOffset,
  parseCatalogParams,
  totalPages,
  type CatalogProduct,
} from "./public";

const URL_BASE = "https://abc.supabase.co";
const ID = "11111111-1111-4111-8111-111111111111";

const row = (over: Record<string, unknown> = {}) => ({
  id: ID,
  slug: "pen",
  name: "Pen",
  unit: "pcs",
  retail_price_paisa: 12550,
  image_path: null,
  category_slug: "stationery",
  category_name: "Stationery",
  in_stock: true,
  total_count: "37",
  ...over,
});

describe("parseCatalogParams", () => {
  it("defaults to no search and page 1", () => {
    expect(parseCatalogParams({})).toEqual({ query: null, page: 1 });
  });

  it("trims and collapses spaces in the search text", () => {
    expect(parseCatalogParams({ q: "  blue   pen " }).query).toBe("blue pen");
  });

  it("treats a blank search as none", () => {
    expect(parseCatalogParams({ q: "   " }).query).toBeNull();
  });

  it("uses the first value when a parameter is repeated", () => {
    expect(parseCatalogParams({ q: ["a", "b"], page: ["2", "3"] })).toEqual({ query: "a", page: 2 });
  });

  it("cuts the search text to 100 characters", () => {
    expect(parseCatalogParams({ q: "a".repeat(500) }).query).toHaveLength(100);
  });

  it.each(["0", "-1", "1.5", "abc", "", "1e3", "99999999", " ", "٣"])(
    "falls back to page 1 for %j",
    (page) => {
      expect(parseCatalogParams({ page }).page).toBe(1);
    },
  );

  it("accepts pages up to the database offset limit", () => {
    expect(parseCatalogParams({ page: String(MAX_PAGE) }).page).toBe(MAX_PAGE);
    expect(parseCatalogParams({ page: String(MAX_PAGE + 1) }).page).toBe(1);
    expect(pageToOffset(MAX_PAGE)).toBeLessThanOrEqual(100000);
  });
});

describe("paging", () => {
  it("turns a page into an offset", () => {
    expect(pageToOffset(1)).toBe(0);
    expect(pageToOffset(3)).toBe(2 * PAGE_SIZE);
  });

  it("counts pages, at least one", () => {
    expect(totalPages(0)).toBe(1);
    expect(totalPages(PAGE_SIZE)).toBe(1);
    expect(totalPages(PAGE_SIZE + 1)).toBe(2);
  });

  it("builds a clean query string", () => {
    expect(listSearch({ query: null, page: 1 })).toBe("");
    expect(listSearch({ query: "pen & ink", page: 2 })).toBe("?q=pen+%26+ink&page=2");
    expect(listSearch({ query: null, page: 3 })).toBe("?page=3");
  });
});

describe("row mapping", () => {
  it("maps search rows, the total and the image URL", () => {
    const { products, total } = mapSearchRows(
      [
        row(),
        row({ id: "22222222-2222-4222-8222-222222222222", image_path: "p/i.png", in_stock: false }),
      ],
      URL_BASE,
    );
    expect(total).toBe(37);
    expect(products[0]).toMatchObject({ slug: "pen", pricePaisa: 12550, imageUrl: null, inStock: true });
    expect(products[1].imageUrl).toBe(`${URL_BASE}/storage/v1/object/public/product-images/p/i.png`);
    expect(products[1].inStock).toBe(false);
  });

  it("returns an empty page for no rows or null", () => {
    expect(mapSearchRows([], URL_BASE)).toEqual({ products: [], total: 0 });
    expect(mapSearchRows(null, URL_BASE)).toEqual({ products: [], total: 0 });
  });

  it("throws on an unexpected shape instead of showing wrong data", () => {
    expect(() => mapSearchRows([row({ retail_price_paisa: "12" })], URL_BASE)).toThrow();
    expect(() => mapSearchRows([row({ in_stock: null })], URL_BASE)).toThrow();
    expect(() => mapSearchRows([{ id: "x" }], URL_BASE)).toThrow();
  });

  it("maps a product with its description, or null when absent", () => {
    const { total_count: _total, ...detail } = row({ description: "Smooth" });
    void _total;
    expect(mapProductRows([detail], URL_BASE)?.description).toBe("Smooth");
    expect(mapProductRows([{ ...detail, description: null }], URL_BASE)?.description).toBeNull();
    expect(mapProductRows([], URL_BASE)).toBeNull();
    expect(mapProductRows(null, URL_BASE)).toBeNull();
  });

  it("maps featured rows in the given order, with no description", () => {
    const { total_count: _t, ...featured } = row({ image_path: "p/i.png", in_stock: false });
    void _t;
    const second = { ...featured, id: "22222222-2222-4222-8222-222222222222", slug: "ink" };
    const products = mapFeaturedRows([featured, second], URL_BASE);
    expect(products.map((p) => p.slug)).toEqual(["pen", "ink"]);
    expect(products[0]).toMatchObject({
      description: null,
      inStock: false,
      imageUrl: `${URL_BASE}/storage/v1/object/public/product-images/p/i.png`,
    });
    expect(mapFeaturedRows(null, URL_BASE)).toEqual([]);
    expect(() => mapFeaturedRows([{ ...featured, in_stock: null }], URL_BASE)).toThrow();
  });

  it("maps categories", () => {
    expect(mapCategoryRows([{ id: ID, slug: "s", name: "S", product_count: 4 }])).toEqual([
      { id: ID, slug: "s", name: "S", productCount: 4 },
    ]);
    expect(() => mapCategoryRows([{ id: ID }])).toThrow();
  });
});

describe("getSiteUrl", () => {
  it("falls back to localhost and strips trailing slashes", () => {
    const saved = process.env.NEXT_PUBLIC_SITE_URL;
    try {
      delete process.env.NEXT_PUBLIC_SITE_URL;
      expect(getSiteUrl()).toBe("http://localhost:3000");
      process.env.NEXT_PUBLIC_SITE_URL = "https://munzir.example//";
      expect(getSiteUrl()).toBe("https://munzir.example");
    } finally {
      if (saved === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
      else process.env.NEXT_PUBLIC_SITE_URL = saved;
    }
  });
});

describe("buildProductJsonLd", () => {
  const product: CatalogProduct = {
    id: ID,
    slug: "pen",
    name: "Pen",
    description: "Smooth",
    unit: "pcs",
    pricePaisa: 12505,
    imageUrl: "https://img/x.png",
    categorySlug: "stationery",
    categoryName: "Stationery",
    inStock: true,
  };

  it("writes the price in PKR from integer paisa", () => {
    const ld = buildProductJsonLd(product, "https://site.example");
    expect(ld.offers).toMatchObject({
      priceCurrency: "PKR",
      price: "125.05",
      url: "https://site.example/products/pen",
    });
    expect(buildProductJsonLd({ ...product, pricePaisa: 5 }, "https://s").offers.price).toBe("0.05");
    expect(buildProductJsonLd({ ...product, pricePaisa: 100000 }, "https://s").offers.price).toBe(
      "1000.00",
    );
  });

  it("sets availability from the stock flag", () => {
    expect(buildProductJsonLd(product, "https://s").offers.availability).toBe(
      "https://schema.org/InStock",
    );
    expect(buildProductJsonLd({ ...product, inStock: false }, "https://s").offers.availability).toBe(
      "https://schema.org/OutOfStock",
    );
  });

  it("leaves out an empty description and image", () => {
    const ld = buildProductJsonLd({ ...product, description: null, imageUrl: null }, "https://s");
    expect(ld).not.toHaveProperty("description");
    expect(ld).not.toHaveProperty("image");
  });

  it("carries no stock quantity", () => {
    expect(JSON.stringify(buildProductJsonLd(product, "https://s"))).not.toMatch(/quantity|on_hand/i);
  });
});

describe("catalogSitemapPaths", () => {
  it("lists the product list, every category and every product", () => {
    expect(catalogSitemapPaths([{ slug: "tools" }], [{ slug: "hammer" }, { slug: "nails" }])).toEqual([
      "/products",
      "/categories/tools",
      "/products/hammer",
      "/products/nails",
    ]);
  });

  it("still lists the product list for an empty catalogue", () => {
    expect(catalogSitemapPaths([], [])).toEqual(["/products"]);
  });
});
