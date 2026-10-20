import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { branches } from "./branches";
import { products } from "./catalog";
import { orderFulfilment, orderStatus, paymentMethod, paymentProofStatus } from "./enums";

// Money is integer paisa (bigint), as in sales.ts. Rows are written only by the
// place_order function (hand-written SQL), never directly by the app (009).
const paisa = (name: string) => bigint(name, { mode: "number" }).notNull();

// Online orders placed on the website (009). Created as `pending`; status
// changes come with 010. A pickup order names an active shop (009 D1); a
// delivery order has no branch until staff assign one.
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // WEB-<YYYY>-<NNNNNN>, reset every year in Asia/Karachi (009 P5).
    number: text("number").notNull().unique(),
    year: integer("year").notNull(),
    seq: integer("seq").notNull(),
    status: orderStatus("status").notNull().default("pending"),
    fulfilment: orderFulfilment("fulfilment").notNull(),
    paymentMethod: paymentMethod("payment_method").notNull(),
    // Slip review flag (010 D3); null for COD. Set by 011, read by change_order_status.
    paymentProofStatus: paymentProofStatus("payment_proof_status"),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "restrict" }),
    customerName: text("customer_name").notNull(),
    customerPhone: text("customer_phone").notNull(),
    customerEmail: text("customer_email"),
    deliveryAddress: text("delivery_address"),
    note: text("note"),
    // Sum of the lines; no fee, discount or tax (009 D2, P4).
    totalPaisa: paisa("total_paisa"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("orders_year_seq_unique").on(t.year, t.seq),
    index("orders_status_created_at_idx").on(t.status, t.createdAt),
    index("orders_branch_idx").on(t.branchId),
    // Same rules as the contact form (007), plus the order fields (009 P3).
    check("orders_customer_name_length", sql`char_length(${t.customerName}) between 1 and 100`),
    check("orders_customer_phone_format", sql`${t.customerPhone} ~ '^[0-9+ -]{7,20}$'`),
    check(
      "orders_customer_email_format",
      // POSIX classes, not \s and \., because backslashes are eaten by the template string.
      sql`${t.customerEmail} is null or (char_length(${t.customerEmail}) <= 200 and ${t.customerEmail} ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$')`,
    ),
    check("orders_note_length", sql`${t.note} is null or char_length(${t.note}) between 1 and 500`),
    check("orders_total_non_negative", sql`${t.totalPaisa} >= 0`),
    check(
      "orders_proof_only_bank_transfer",
      sql`${t.paymentMethod} = 'bank_transfer' or ${t.paymentProofStatus} is null`,
    ),
    check(
      "orders_fulfilment_fields",
      sql`(${t.fulfilment} = 'pickup' and ${t.branchId} is not null and ${t.deliveryAddress} is null)
        or (${t.fulfilment} = 'delivery' and ${t.deliveryAddress} is not null and char_length(${t.deliveryAddress}) between 1 and 500)`,
    ),
  ],
).enableRLS();

// Order lines (immutable). Snapshots keep what was ordered even if the product
// changes later. Whole quantities only online (009 P2).
export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Orders are never deleted by the app; cascade only keeps test cleanup simple.
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    productName: text("product_name").notNull(),
    unit: text("unit").notNull(),
    unitPricePaisa: paisa("unit_price_paisa"),
    quantity: integer("quantity").notNull(),
    lineTotalPaisa: paisa("line_total_paisa"),
  },
  (t) => [
    unique("order_items_order_product_unique").on(t.orderId, t.productId),
    check("order_items_quantity_range", sql`${t.quantity} between 1 and 999`),
    check("order_items_amounts_non_negative", sql`${t.unitPricePaisa} >= 0 and ${t.lineTotalPaisa} >= 0`),
    check("order_items_line_total_matches", sql`${t.lineTotalPaisa} = ${t.unitPricePaisa} * ${t.quantity}`),
  ],
).enableRLS();

// Insert-only history of status changes. place_order writes the first row
// (null → pending, changed_by null = the customer); 010 adds the rest.
export const orderStatusHistory = pgTable(
  "order_status_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    fromStatus: orderStatus("from_status"),
    toStatus: orderStatus("to_status").notNull(),
    reason: text("reason"),
    changedBy: uuid("changed_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("order_status_history_order_idx").on(t.orderId, t.createdAt)],
).enableRLS();

// Every bank-transfer slip and its decision (011). Written only by the
// submit_payment_proof and review_payment_proof functions (hand-written SQL);
// orders.payment_proof_status mirrors the newest row. Slips are never deleted (P9).
export const paymentProofs = pgTable(
  "payment_proofs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "restrict" }),
    // <orderId>/<uuid>.<ext> in the private payment-slips bucket.
    storagePath: text("storage_path").notNull().unique(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    status: paymentProofStatus("status").notNull().default("submitted"),
    reviewReason: text("review_reason"),
    // auth.uid() of the reviewer; null until reviewed.
    reviewedBy: uuid("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("payment_proofs_order_idx").on(t.orderId, t.createdAt),
    check(
      "payment_proofs_content_type",
      sql`${t.contentType} in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')`,
    ),
    check("payment_proofs_size_range", sql`${t.sizeBytes} between 1 and 5242880`),
    check(
      "payment_proofs_reason_length",
      sql`${t.reviewReason} is null or char_length(${t.reviewReason}) between 1 and 500`,
    ),
  ],
).enableRLS();

// Last used order sequence per year. Only place_order touches it.
export const orderCounters = pgTable("order_counters", {
  year: integer("year").primaryKey(),
  lastSeq: integer("last_seq").notNull(),
}).enableRLS();
