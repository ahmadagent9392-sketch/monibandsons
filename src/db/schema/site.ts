import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { products } from "./catalog";
import { inquiryTopic } from "./enums";

// Website contact-form messages (007). Written only by the submit_inquiry
// function (hand-written SQL), read by the owner only; staff mark them handled
// through set_inquiry_handled. Never edited or deleted by the app.
export const inquiries = pgTable(
  "inquiries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    email: text("email"),
    topic: inquiryTopic("topic").notNull().default("general"),
    message: text("message").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    handledAt: timestamp("handled_at", { withTimezone: true }),
    // auth.uid() of the owner who marked it handled.
    handledBy: uuid("handled_by"),
  },
  (t) => [
    index("inquiries_created_at_idx").on(t.createdAt.desc()),
    check("inquiries_name_length", sql`char_length(${t.name}) between 1 and 100`),
    check("inquiries_phone_format", sql`${t.phone} ~ '^[0-9+ -]{7,20}$'`),
    check(
      "inquiries_email_format",
      // POSIX classes, not \s and \., because backslashes are eaten by the template string.
      sql`${t.email} is null or (char_length(${t.email}) <= 200 and ${t.email} ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$')`,
    ),
    check("inquiries_message_length", sql`char_length(${t.message}) between 1 and 2000`),
    check(
      "inquiries_handled_pair",
      sql`(${t.handledAt} is null) = (${t.handledBy} is null)`,
    ),
  ],
).enableRLS();

// Home page banners (008). Owner only (RLS); the public site reads active ones
// through site_banners_public. Rows may be deleted (008 P6).
export const siteBanners = pgTable(
  "site_banners",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Also the image's alt text (008 P1).
    title: text("title").notNull(),
    subtitle: text("subtitle"),
    // Object path inside the `site-images` storage bucket.
    imagePath: text("image_path").notNull(),
    // A site path ("/products") or an https:// address (008 P2).
    linkUrl: text("link_url"),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("site_banners_active_order_idx").on(t.isActive, t.sortOrder),
    check(
      "site_banners_title_length",
      sql`char_length(btrim(${t.title})) >= 1 and char_length(${t.title}) <= 80`,
    ),
    check(
      "site_banners_subtitle_length",
      sql`${t.subtitle} is null or (char_length(btrim(${t.subtitle})) >= 1 and char_length(${t.subtitle}) <= 200)`,
    ),
    check("site_banners_image_path_length", sql`char_length(${t.imagePath}) between 1 and 300`),
    check(
      "site_banners_link_url_format",
      // A site path (one "/", not "//") or https://, no spaces, no backslash
      // (browsers read "/\host" as "//host"). chr(92) is "\": backslashes are
      // eaten by the template string, so none are written here.
      sql`${t.linkUrl} is null or (
        char_length(${t.linkUrl}) <= 500
        and strpos(${t.linkUrl}, chr(92)) = 0
        and (${t.linkUrl} ~ '^/([^/[:space:]][^[:space:]]*)?$'
             or ${t.linkUrl} ~ '^https://[^/[:space:]][^[:space:]]*$')
      )`,
    ),
    check("site_banners_sort_order_range", sql`${t.sortOrder} between -1000 and 1000`),
  ],
).enableRLS();

// Products picked by the owner for the home page (008 P5). One row per product.
// The public site reads them through catalog_featured, which hides inactive ones.
export const featuredProducts = pgTable(
  "featured_products",
  {
    // Products are never deleted; cascade only keeps test cleanup simple.
    productId: uuid("product_id")
      .primaryKey()
      .references(() => products.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("featured_products_sort_order_range", sql`${t.sortOrder} between -1000 and 1000`),
  ],
).enableRLS();
