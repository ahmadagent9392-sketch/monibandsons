import { sql } from "drizzle-orm";
import {
  check,
  index,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { branches } from "./branches";
import { products } from "./catalog";
import { stockMovementType } from "./enums";

// Append-only ledger (domain invariant 1). Stock on hand is the sum of
// `quantity` per (branch, product); it is never stored. Rows are written only
// by the record_* RPCs (hand-written SQL), never directly by the app.
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "restrict" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    type: stockMovementType("type").notNull(),
    // Signed, up to 3 decimals (003 D1). A string in TS so no float is involved.
    quantity: numeric("quantity", { precision: 12, scale: 3, mode: "string" }).notNull(),
    reason: text("reason"),
    reference: text("reference"),
    createdBy: uuid("created_by")
      .notNull()
      .default(sql`auth.uid()`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("stock_movements_branch_product_idx").on(t.branchId, t.productId),
    index("stock_movements_created_at_idx").on(t.createdAt),
    check(
      "stock_movements_quantity_sign",
      sql`(${t.type} in ('purchase', 'return', 'transfer_in') and ${t.quantity} > 0)
        or (${t.type} in ('sale', 'online_order', 'transfer_out') and ${t.quantity} < 0)
        or (${t.type} = 'adjustment' and ${t.quantity} <> 0)`,
    ),
    check(
      "stock_movements_adjustment_reason",
      sql`${t.type} <> 'adjustment' or length(btrim(${t.reason})) > 0`,
    ),
  ],
).enableRLS();

// Low-stock threshold per product per branch (003). An item is low when a
// threshold exists and on hand <= min_quantity.
export const stockThresholds = pgTable(
  "stock_thresholds",
  {
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "restrict" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    minQuantity: numeric("min_quantity", { precision: 12, scale: 3, mode: "string" }).notNull(),
    updatedBy: uuid("updated_by").default(sql`auth.uid()`),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.branchId, t.productId] }),
    check("stock_thresholds_min_quantity_non_negative", sql`${t.minQuantity} >= 0`),
  ],
).enableRLS();
