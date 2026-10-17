import { sql, type SQL } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

// URL slug for the public catalogue (006 P1), generated from `name` by Postgres:
// lower case, every run of other characters becomes one "-", no "-" at the ends.
// The owner never types it. Two names with the same slug clash (23505, 006 P2).
// Keep in sync with `slugify` in src/lib/catalog/schema.ts.
const slugFromName = (): SQL =>
  sql`trim(both '-' from regexp_replace(lower(name), '[^a-z0-9]+', '-', 'g'))`;

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull().unique(),
    slug: text("slug").notNull().unique().generatedAlwaysAs(slugFromName),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [check("categories_slug_not_empty", sql`${t.slug} <> ''`)],
).enableRLS();

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "restrict" }),
    name: text("name").notNull().unique(),
    slug: text("slug").notNull().unique().generatedAlwaysAs(slugFromName),
    description: text("description"),
    // Free text until the client answers domain.md open question 15.
    unit: text("unit").notNull(),
    // One price everywhere (002 D2). Integer paisa; never a float.
    retailPricePaisa: bigint("retail_price_paisa", { mode: "number" }).notNull(),
    // Object path inside the `product-images` storage bucket.
    imagePath: text("image_path"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("products_category_id_idx").on(t.categoryId),
    check("products_retail_price_paisa_non_negative", sql`${t.retailPricePaisa} >= 0`),
    check("products_slug_not_empty", sql`${t.slug} <> ''`),
  ],
).enableRLS();
