import { z } from "zod";
import { imageExtension, publicImageUrl } from "@/lib/catalog/images";

// Website content admin rules (008). They mirror the table checks on
// `site_banners` and `featured_products`, so a clean form never reaches a
// database error. The database stays the real guard. Pure, no I/O.

export const SITE_IMAGE_BUCKET = "site-images";
// Cache tag on the home page content; a save in /admin/site expires it (008 P7).
export const SITE_CONTENT_TAG = "site-content";
export const BANNER_LIMITS = { title: 80, subtitle: 200, link: 500 } as const;
export const SORT_ORDER_MIN = -1000;
export const SORT_ORDER_MAX = 1000;
export const MAX_PUBLIC_BANNERS = 5;
export const MAX_PUBLIC_FEATURED = 8;

// Same as the site_banners_link_url_format check (008 P2): a site path with one
// leading "/" (not "//"), or https:// with a host; no spaces, no backslash
// (browsers read "/\host" as "//host").
const SITE_PATH = /^\/([^/\s][^\s]*)?$/;
const HTTPS_URL = /^https:\/\/[^/\s][^\s]*$/;

/** True when the link is one a banner may carry (008 P2). */
export function isAllowedBannerLink(link: string): boolean {
  return (
    link.length <= BANNER_LIMITS.link &&
    !link.includes("\\") &&
    (SITE_PATH.test(link) || HTTPS_URL.test(link))
  );
}

/** Outside links open in a new tab (008 P2). */
export function isExternalLink(link: string): boolean {
  return link.startsWith("https://");
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const BANNER_IMAGE_PATH = new RegExp(`^banners/(${UUID})/${UUID}\\.(jpg|png|webp)$`);

/** `banners/<bannerId>/<uuid>.<ext>`: a new name every upload, so browsers never show a stale image. */
export function bannerImagePath(bannerId: string, mimeType: string, uniqueId: string): string {
  return `banners/${bannerId}/${uniqueId}.${imageExtension(mimeType)}`;
}

/** True when the path is an uploaded image of this banner (not another banner's file). */
export function isBannerImagePath(path: string, bannerId: string): boolean {
  const match = BANNER_IMAGE_PATH.exec(path);
  return match !== null && match[1] === bannerId;
}

export function siteImageUrl(supabaseUrl: string, path: string): string {
  return publicImageUrl(supabaseUrl, SITE_IMAGE_BUCKET, path);
}

const sortOrder = z
  .string()
  .trim()
  .transform((v) => (v === "" ? "0" : v))
  .pipe(
    z
      .string()
      .regex(/^-?[0-9]{1,4}$/, "Enter a whole number")
      .transform(Number)
      .pipe(
        z
          .number()
          .min(SORT_ORDER_MIN, `Use a number from ${SORT_ORDER_MIN} to ${SORT_ORDER_MAX}`)
          .max(SORT_ORDER_MAX, `Use a number from ${SORT_ORDER_MIN} to ${SORT_ORDER_MAX}`),
      ),
  );

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters`)
    .transform((v) => (v === "" ? null : v));

export const bannerSchema = z
  .object({
    id: z.uuid({ error: "Missing banner id" }),
    title: z
      .string()
      .trim()
      .min(1, "Please enter a title")
      .max(BANNER_LIMITS.title, `Use at most ${BANNER_LIMITS.title} characters`),
    subtitle: optionalText(BANNER_LIMITS.subtitle),
    linkUrl: optionalText(BANNER_LIMITS.link).refine(
      (v) => v === null || isAllowedBannerLink(v),
      "Use a path on this site (like /products) or a full https:// address",
    ),
    imagePath: z.string().min(1, "Please upload an image"),
    sortOrder,
    isActive: z.boolean(),
  })
  .refine((b) => isBannerImagePath(b.imagePath, b.id), {
    path: ["imagePath"],
    message: "Please upload the image again",
  });

export type BannerInput = z.infer<typeof bannerSchema>;

export const featuredSchema = z.object({
  productId: z.uuid({ error: "Choose a product" }),
  sortOrder,
});

export type FeaturedInput = z.infer<typeof featuredSchema>;

export type FeaturedFormState =
  | {
      error?: string;
      fieldErrors?: Record<string, string[] | undefined>;
      /** True after a save, so the small inline forms can say so. */
      saved?: boolean;
    }
  | undefined;

export const featuredRemoveSchema = z.object({ productId: z.uuid() });

export type FeaturedAdminRow = {
  productId: string;
  name: string;
  sortOrder: number;
  /** False when the product or its category is inactive: not shown on the home page (008 P5). */
  visible: boolean;
};

const featuredAdminRow = z.object({
  product_id: z.uuid(),
  sort_order: z.number().int(),
  products: z.object({
    name: z.string(),
    is_active: z.boolean(),
    categories: z.object({ is_active: z.boolean() }),
  }),
});

/**
 * Rows of `featured_products` with their product and category embedded, sorted
 * the way `catalog_featured` sorts them (order, then name). Throws on a bad shape.
 */
export function mapFeaturedAdminRows(rows: unknown): FeaturedAdminRow[] {
  return z
    .array(featuredAdminRow)
    .parse(rows ?? [])
    .map((row) => ({
      productId: row.product_id,
      name: row.products.name,
      sortOrder: row.sort_order,
      visible: row.products.is_active && row.products.categories.is_active,
    }))
    .sort(
      (a, b) =>
        a.sortOrder - b.sortOrder ||
        (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) ||
        (a.productId < b.productId ? -1 : 1),
    );
}

/** Ids the home page will show: the first 8 visible rows, in list order (008 P5). */
export function shownFeaturedIds(rows: FeaturedAdminRow[]): Set<string> {
  return new Set(
    rows
      .filter((r) => r.visible)
      .slice(0, MAX_PUBLIC_FEATURED)
      .map((r) => r.productId),
  );
}

/** The banner form as plain strings (missing = empty), plus the active checkbox. */
export type BannerValues = {
  id: string;
  title: string;
  subtitle: string;
  linkUrl: string;
  imagePath: string;
  sortOrder: string;
  isActive: boolean;
};

export type BannerFormState =
  | {
      error?: string;
      fieldErrors?: Record<string, string[] | undefined>;
      values?: BannerValues;
    }
  | undefined;

export const bannerIdSchema = z.object({ id: z.uuid() });
export const bannerActiveSchema = z.object({
  id: z.uuid(),
  active: z.enum(["true", "false"]).transform((v) => v === "true"),
});

export function readBannerValues(formData: FormData): BannerValues {
  const text = (key: string) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : "";
  };
  return {
    id: text("id"),
    title: text("title"),
    subtitle: text("subtitle"),
    linkUrl: text("linkUrl"),
    imagePath: text("imagePath"),
    sortOrder: text("sortOrder"),
    isActive: formData.get("isActive") === "on",
  };
}

export type PublicBanner = {
  id: string;
  title: string;
  subtitle: string | null;
  imageUrl: string;
  linkUrl: string | null;
  external: boolean;
};

const publicBannerRow = z.object({
  id: z.uuid(),
  title: z.string(),
  subtitle: z.string().nullable(),
  image_path: z.string(),
  link_url: z.string().nullable(),
});

/**
 * Rows from `site_banners_public`, in the order the database gave them.
 * Throws on an unexpected shape. A link that fails the P2 rule (it cannot pass
 * the table check, but the page must never render a bad href) is dropped.
 */
export function mapPublicBannerRows(rows: unknown, supabaseUrl: string): PublicBanner[] {
  return z
    .array(publicBannerRow)
    .parse(rows ?? [])
    .map((row) => {
      const link = row.link_url !== null && isAllowedBannerLink(row.link_url) ? row.link_url : null;
      return {
        id: row.id,
        title: row.title,
        subtitle: row.subtitle,
        imageUrl: siteImageUrl(supabaseUrl, row.image_path),
        linkUrl: link,
        external: link !== null && isExternalLink(link),
      };
    });
}
