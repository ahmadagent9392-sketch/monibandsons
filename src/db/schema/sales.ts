import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { branches } from "./branches";
import { products } from "./catalog";

// Money is integer paisa (bigint). `mode: "number"` is safe: every amount is far
// below 2^53 paisa. Rows are written only by the create_invoice RPC
// (hand-written SQL), never directly by the app; invoices are immutable (004).
const paisa = (name: string) => bigint(name, { mode: "number" }).notNull();

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "restrict" }),
    // <BRANCHCODE>-<YYYY>-<NNNNNN>, per branch, reset every year (004 D2).
    number: text("number").notNull().unique(),
    year: integer("year").notNull(),
    seq: integer("seq").notNull(),
    customerName: text("customer_name"),
    customerPhone: text("customer_phone"),
    subtotalPaisa: paisa("subtotal_paisa"),
    discountPaisa: paisa("discount_paisa"),
    totalPaisa: paisa("total_paisa"),
    cashReceivedPaisa: paisa("cash_received_paisa"),
    createdBy: uuid("created_by")
      .notNull()
      .default(sql`auth.uid()`),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("invoices_branch_year_seq_unique").on(t.branchId, t.year, t.seq),
    index("invoices_branch_created_at_idx").on(t.branchId, t.createdAt),
    check("invoices_amounts_non_negative", sql`${t.subtotalPaisa} >= 0 and ${t.discountPaisa} >= 0 and ${t.totalPaisa} >= 0 and ${t.cashReceivedPaisa} >= 0`),
    check("invoices_discount_within_subtotal", sql`${t.discountPaisa} <= ${t.subtotalPaisa}`),
    check("invoices_total_matches", sql`${t.totalPaisa} = ${t.subtotalPaisa} - ${t.discountPaisa}`),
    check("invoices_cash_covers_total", sql`${t.cashReceivedPaisa} >= ${t.totalPaisa}`),
  ],
).enableRLS();

export const invoiceItems = pgTable(
  "invoice_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "restrict" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    // Snapshots: the invoice keeps what was sold even if the product changes later.
    productName: text("product_name").notNull(),
    unit: text("unit").notNull(),
    unitPricePaisa: paisa("unit_price_paisa"),
    // Up to 3 decimals (003 D1). A string in TS so no float is involved.
    quantity: numeric("quantity", { precision: 12, scale: 3, mode: "string" }).notNull(),
    lineTotalPaisa: paisa("line_total_paisa"),
  },
  (t) => [
    index("invoice_items_invoice_idx").on(t.invoiceId),
    check("invoice_items_quantity_positive", sql`${t.quantity} > 0`),
    check("invoice_items_amounts_non_negative", sql`${t.unitPricePaisa} >= 0 and ${t.lineTotalPaisa} >= 0`),
  ],
).enableRLS();

// Last used invoice sequence per (branch, year). Only create_invoice touches it.
export const invoiceCounters = pgTable(
  "invoice_counters",
  {
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "restrict" }),
    year: integer("year").notNull(),
    lastSeq: integer("last_seq").notNull(),
  },
  (t) => [primaryKey({ columns: [t.branchId, t.year] })],
).enableRLS();
