import { describe, expect, it } from "vitest";
import {
  bannerImagePath,
  bannerSchema,
  featuredRemoveSchema,
  featuredSchema,
  isAllowedBannerLink,
  mapFeaturedAdminRows,
  shownFeaturedIds,
  isBannerImagePath,
  isExternalLink,
  mapPublicBannerRows,
  readBannerValues,
  siteImageUrl,
} from "./content";

const URL_BASE = "https://abc.supabase.co";
const BANNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const FILE = "33333333-3333-4333-8333-333333333333";
const PATH = `banners/${BANNER}/${FILE}.png`;

const banner = (over: Record<string, unknown> = {}) => ({
  id: BANNER,
  title: "Summer sale",
  subtitle: "",
  linkUrl: "",
  imagePath: PATH,
  sortOrder: "",
  isActive: true,
  ...over,
});

const errorsOf = (input: unknown) => {
  const result = bannerSchema.safeParse(input);
  return result.success ? {} : result.error.flatten().fieldErrors;
};

describe("isAllowedBannerLink (008 P2, same cases as the RLS tests)", () => {
  it.each([
    "/",
    "/products",
    "/categories/pipes?page=2#top",
    "https://example.com",
    "https://example.com/a/b?c=d",
    "/" + "a".repeat(499),
  ])("accepts %j", (link) => {
    expect(isAllowedBannerLink(link)).toBe(true);
  });

  it.each([
    "",
    "http://example.com",
    "javascript:alert(1)",
    "//evil.example",
    "/\\evil.example",
    "/a\\b",
    "/my products",
    "/a\tb",
    "products",
    "https://",
    "https:///evil",
    "HTTPS://example.com",
    "data:text/html,hi",
    "/" + "a".repeat(500),
    " /products",
    "/products\n",
  ])("rejects %j", (link) => {
    expect(isAllowedBannerLink(link)).toBe(false);
  });

  it("marks only https links as external", () => {
    expect(isExternalLink("https://example.com")).toBe(true);
    expect(isExternalLink("/products")).toBe(false);
  });
});

describe("banner image paths", () => {
  it("builds banners/<bannerId>/<uuid>.<ext>", () => {
    expect(bannerImagePath(BANNER, "image/png", FILE)).toBe(PATH);
    expect(bannerImagePath(BANNER, "image/jpeg", FILE)).toBe(`banners/${BANNER}/${FILE}.jpg`);
    expect(bannerImagePath(BANNER, "image/webp", FILE)).toBe(`banners/${BANNER}/${FILE}.webp`);
    expect(() => bannerImagePath(BANNER, "image/gif", FILE)).toThrow();
  });

  it("accepts only an image in this banner's folder", () => {
    expect(isBannerImagePath(PATH, BANNER)).toBe(true);
    expect(isBannerImagePath(PATH, OTHER)).toBe(false);
    expect(isBannerImagePath(`banners/${BANNER}/${FILE}.gif`, BANNER)).toBe(false);
    expect(isBannerImagePath(`banners/${BANNER}/../${FILE}.png`, BANNER)).toBe(false);
    expect(isBannerImagePath(`x/banners/${BANNER}/${FILE}.png`, BANNER)).toBe(false);
    expect(isBannerImagePath(`${BANNER}/${FILE}.png`, BANNER)).toBe(false);
    expect(isBannerImagePath("", BANNER)).toBe(false);
  });

  it("builds the public URL in the site-images bucket", () => {
    expect(siteImageUrl(`${URL_BASE}/`, PATH)).toBe(
      `${URL_BASE}/storage/v1/object/public/site-images/${PATH}`,
    );
  });
});

describe("bannerSchema", () => {
  it("trims, turns empty optional fields into null and defaults the order to 0", () => {
    const parsed = bannerSchema.parse(
      banner({ title: "  Summer sale ", subtitle: "  ", linkUrl: " /products " }),
    );
    expect(parsed).toEqual({
      id: BANNER,
      title: "Summer sale",
      subtitle: null,
      linkUrl: "/products",
      imagePath: PATH,
      sortOrder: 0,
      isActive: true,
    });
  });

  it("accepts the limits exactly", () => {
    const parsed = bannerSchema.parse(
      banner({ title: "t".repeat(80), subtitle: "s".repeat(200), sortOrder: "-1000" }),
    );
    expect(parsed.sortOrder).toBe(-1000);
    expect(bannerSchema.parse(banner({ sortOrder: " 1000 " })).sortOrder).toBe(1000);
  });

  it.each([
    ["title", { title: "" }],
    ["title", { title: "   " }],
    ["title", { title: "t".repeat(81) }],
    ["subtitle", { subtitle: "s".repeat(201) }],
    ["linkUrl", { linkUrl: "http://example.com" }],
    ["linkUrl", { linkUrl: "javascript:alert(1)" }],
    ["linkUrl", { linkUrl: "//evil.example" }],
    ["linkUrl", { linkUrl: "/\\evil.example" }],
    ["imagePath", { imagePath: "" }],
    ["imagePath", { imagePath: `banners/${OTHER}/${FILE}.png` }],
    ["sortOrder", { sortOrder: "1001" }],
    ["sortOrder", { sortOrder: "-1001" }],
    ["sortOrder", { sortOrder: "1.5" }],
    ["sortOrder", { sortOrder: "abc" }],
    ["sortOrder", { sortOrder: "1e3" }],
    ["sortOrder", { sortOrder: "99999" }],
    ["id", { id: "not-a-uuid" }],
  ])("rejects a bad %s (%j)", (field, over) => {
    expect(errorsOf(banner(over))).toHaveProperty(field);
  });
});

describe("featuredSchema", () => {
  it("accepts a product id and an order", () => {
    expect(featuredSchema.parse({ productId: BANNER, sortOrder: "-3" })).toEqual({
      productId: BANNER,
      sortOrder: -3,
    });
    expect(featuredSchema.parse({ productId: BANNER, sortOrder: "" }).sortOrder).toBe(0);
  });

  it.each([
    { productId: "", sortOrder: "1" },
    { productId: "x", sortOrder: "1" },
    { productId: BANNER, sortOrder: "2000" },
  ])("rejects %j", (input) => {
    expect(featuredSchema.safeParse(input).success).toBe(false);
  });
});

describe("readBannerValues", () => {
  it("reads strings, missing fields as empty, and the active checkbox", () => {
    const form = new FormData();
    form.set("id", BANNER);
    form.set("title", "Sale");
    form.set("isActive", "on");
    expect(readBannerValues(form)).toEqual({
      id: BANNER,
      title: "Sale",
      subtitle: "",
      linkUrl: "",
      imagePath: "",
      sortOrder: "",
      isActive: true,
    });
    form.delete("isActive");
    expect(readBannerValues(form).isActive).toBe(false);
  });

  it("ignores a file where text is expected", () => {
    const form = new FormData();
    form.set("title", new Blob(["x"]));
    expect(readBannerValues(form).title).toBe("");
  });
});

describe("mapPublicBannerRows", () => {
  const row = (over: Record<string, unknown> = {}) => ({
    id: BANNER,
    title: "Sale",
    subtitle: null,
    image_path: PATH,
    link_url: null,
    ...over,
  });

  it("maps rows in order with image URLs and link kinds", () => {
    const rows = mapPublicBannerRows(
      [
        row({ link_url: "/products", subtitle: "Now on" }),
        row({ id: OTHER, link_url: "https://example.com" }),
        row({ id: FILE }),
      ],
      URL_BASE,
    );
    expect(rows.map((r) => r.id)).toEqual([BANNER, OTHER, FILE]);
    expect(rows[0]).toEqual({
      id: BANNER,
      title: "Sale",
      subtitle: "Now on",
      imageUrl: `${URL_BASE}/storage/v1/object/public/site-images/${PATH}`,
      linkUrl: "/products",
      external: false,
    });
    expect(rows[1]).toMatchObject({ linkUrl: "https://example.com", external: true });
    expect(rows[2]).toMatchObject({ linkUrl: null, external: false });
  });

  it("drops a link that breaks the rule instead of rendering it", () => {
    const [mapped] = mapPublicBannerRows([row({ link_url: "javascript:alert(1)" })], URL_BASE);
    expect(mapped).toMatchObject({ linkUrl: null, external: false });
  });

  it("returns nothing for null and throws on an unexpected shape", () => {
    expect(mapPublicBannerRows(null, URL_BASE)).toEqual([]);
    expect(() => mapPublicBannerRows([row({ image_path: null })], URL_BASE)).toThrow();
    expect(() => mapPublicBannerRows([{ id: BANNER }], URL_BASE)).toThrow();
  });
});

describe("featured admin rows", () => {
  const P = (n: number) => `${n}${n}${n}${n}${n}${n}${n}${n}-${n}${n}${n}${n}-4${n}${n}${n}-8${n}${n}${n}-${String(n).repeat(12)}`;
  const raw = (n: number, name: string, sort: number, active = true, categoryActive = true) => ({
    product_id: P(n),
    sort_order: sort,
    products: { name, is_active: active, categories: { is_active: categoryActive } },
  });

  it("sorts by order, then name, and marks hidden products", () => {
    const rows = mapFeaturedAdminRows([
      raw(1, "Nails", 5),
      raw(2, "Bolts", 5),
      raw(3, "Wire", -1, false),
      raw(4, "Glue", 0, true, false),
    ]);
    expect(rows.map((r) => r.name)).toEqual(["Wire", "Glue", "Bolts", "Nails"]);
    expect(rows.map((r) => r.visible)).toEqual([false, false, true, true]);
    expect(rows[2]).toEqual({ productId: P(2), name: "Bolts", sortOrder: 5, visible: true });
  });

  it("returns nothing for null and throws on a missing product", () => {
    expect(mapFeaturedAdminRows(null)).toEqual([]);
    expect(() => mapFeaturedAdminRows([{ product_id: P(1), sort_order: 0, products: null }])).toThrow();
  });

  it("shows only the first 8 visible rows; hidden ones take no place", () => {
    const rows = mapFeaturedAdminRows([
      raw(1, "hidden", -10, false), // first in order, but hidden
      ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => raw(n, `p${n}`, n)), // eight visible
      raw(0, "ninth", 100), // ninth visible
    ]);
    const shown = shownFeaturedIds(rows);
    expect(shown.size).toBe(8);
    expect(shown.has(P(1))).toBe(false); // hidden
    expect(shown.has(P(0))).toBe(false); // ninth visible
    expect(shown.has(P(2))).toBe(true);
  });
});

describe("featuredRemoveSchema", () => {
  it("needs a product id", () => {
    expect(featuredRemoveSchema.safeParse({ productId: BANNER }).success).toBe(true);
    expect(featuredRemoveSchema.safeParse({ productId: "x" }).success).toBe(false);
  });
});
