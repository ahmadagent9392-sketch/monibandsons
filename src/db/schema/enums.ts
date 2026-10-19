import { pgEnum } from "drizzle-orm/pg-core";

export const staffRole = pgEnum("staff_role", [
  "owner",
  "branch_manager",
  "cashier",
  "online_staff",
]);

// transfer_out / transfer_in stay here only so transfers can be added later
// without a redesign; transfers are not in Plan 3.
export const stockMovementType = pgEnum("stock_movement_type", [
  "purchase",
  "sale",
  "adjustment",
  "online_order",
  "return",
  "transfer_out",
  "transfer_in",
]);

// Topic chosen on the website contact form (007).
export const inquiryTopic = pgEnum("inquiry_topic", [
  "general",
  "associates",
  "solution_hub",
  "social_media",
  "products",
]);

export const branchKind =pgEnum("branch_kind", ["shop", "godown"]);

// The 7 online order statuses (docs/domain.md). All are created in 009 so the
// state machine in 010 needs no enum change; 009 only ever writes `pending`.
export const orderStatus = pgEnum("order_status", [
  "pending",
  "confirmed",
  "processing",
  "ready",
  "dispatched",
  "completed",
  "cancelled",
]);

export const orderFulfilment = pgEnum("order_fulfilment", ["pickup", "delivery"]);

export const paymentMethod = pgEnum("payment_method", ["cod", "bank_transfer"]);

// Bank-transfer slip review flag on a Pending order (010 adds the column and the
// Confirm check; 011 adds the upload and the review). Not an order status.
export const paymentProofStatus = pgEnum("payment_proof_status", [
  "submitted",
  "approved",
  "rejected",
]);
