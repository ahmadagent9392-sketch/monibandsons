import { z } from "zod";
import { fulfilmentLabel, ORDER_STATUSES, paymentLabel, statusLabel, type OrderStatus } from "./order";

// Customer order tracking (013). Pure, no I/O. The database function track_order
// decides what may be shown; this file checks its answer, turns it into customer
// wording and maps every refusal to one calm message (013 P1, P3).

export const TRACK_NOT_FOUND =
  "We could not find an order with that number and phone number. Please check both and try again.";
const TRACK_GENERIC = "We could not look up your order. Please try again.";

// ---------------------------------------------------------------------------
// Input

/** The two fields. Format is not checked here: a badly typed number is simply "not found" (013 P1). */
export const trackInputSchema = z.object({
  number: z
    .string()
    .trim()
    .min(1, "Enter your order number")
    .max(40, "Enter your order number")
    .transform((v) => v.toUpperCase()),
  phone: z.string().trim().min(1, "Enter the phone number you gave when ordering").max(40, "Enter the phone number you gave when ordering"),
});
export type TrackInput = z.infer<typeof trackInputSchema>;

export type TrackValues = Record<"number" | "phone", string>;

const ORDER_NUMBER_PATTERN = /^WEB-\d{4}-\d{6}$/;

/** The order number from a `/track?number=` link (013 P5): only a well-formed number is used, anything else is empty. */
export function initialTrackNumber(value: string | string[] | undefined): string {
  const text = (Array.isArray(value) ? value[0] : value)?.trim().toUpperCase() ?? "";
  return ORDER_NUMBER_PATTERN.test(text) ? text : "";
}

/** The link the confirmation screen shows: the number only, never the phone (013 D3). */
export const trackHref = (orderNumber: string) => `/track?number=${encodeURIComponent(orderNumber)}`;

/** Date and time in Pakistan time, e.g. "17 Oct 2026, 08:15 pm". */
export function formatTrackTime(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

/** The fields as plain strings (missing = empty). */
export function readTrackValues(formData: FormData): TrackValues {
  const text = (key: keyof TrackValues) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : "";
  };
  return { number: text("number"), phone: text("phone") };
}

// ---------------------------------------------------------------------------
// Result (013 P2): exactly what track_order returns, nothing about the customer.

const statusEnum = z.enum(ORDER_STATUSES.map((s) => s.value) as [OrderStatus, ...OrderStatus[]]);

export const trackResultSchema = z.object({
  number: z.string(),
  status: statusEnum,
  fulfilment: z.enum(["pickup", "delivery"]),
  payment_method: z.enum(["cod", "bank_transfer"]),
  payment_proof_status: z.enum(["submitted", "approved", "rejected"]).nullable(),
  created_at: z.string(),
  total_paisa: z.number().int().nonnegative(),
  pickup_shop: z.string().nullable(),
  lines: z.array(
    z.object({
      name: z.string(),
      unit: z.string(),
      unit_price_paisa: z.number().int().nonnegative(),
      quantity: z.number().int().positive(),
      line_total_paisa: z.number().int().nonnegative(),
    }),
  ),
  history: z.array(z.object({ status: statusEnum, at: z.string() })),
});
export type TrackResult = z.infer<typeof trackResultSchema>;

/** Check the database answer. Null for any unexpected shape. */
export function parseTrackResult(data: unknown): TrackResult | null {
  const parsed = trackResultSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

export type TrackState =
  | {
      result?: TrackResult;
      error?: string;
      fieldErrors?: Partial<Record<keyof TrackValues, string[]>>;
      values?: TrackValues;
    }
  | undefined;

/**
 * Turn a track_order error into text for the customer. Every miss gives the same
 * message, so the page does not reveal whether an order exists (013 P1). Database
 * text is never shown.
 */
export function trackRefusal(error: { code?: string; message?: string } | null | undefined): { error: string } {
  if (error && error.code === "23514" && error.message === "order:track_not_found") {
    return { error: TRACK_NOT_FOUND };
  }
  return { error: TRACK_GENERIC };
}

// ---------------------------------------------------------------------------
// Wording (013 P3)

/** One plain sentence about where the order stands. Staff reasons never appear (013 D2). */
export function customerStatusText(
  status: OrderStatus,
  fulfilment: "pickup" | "delivery",
  pickupShop: string | null,
): string {
  const pickup = fulfilment === "pickup";
  switch (status) {
    case "pending":
      return "We have your order and will call you to confirm it.";
    case "confirmed":
      return "Your order is confirmed. We will start getting it ready.";
    case "processing":
      return "We are getting your order ready.";
    case "ready":
      return pickup
        ? pickupShop
          ? `Your order is ready. You can collect it at ${pickupShop}.`
          : "Your order is ready. You can collect it from the shop."
        : "Your order is ready and will be sent out soon.";
    case "dispatched":
      return "Your order is on its way to you.";
    case "completed":
      return pickup ? "Your order was collected. Thank you for shopping with us." : "Your order was delivered. Thank you for shopping with us.";
    case "cancelled":
      return "This order was cancelled. Please contact us if you have any questions.";
  }
}

/** True when the customer should be pointed to the slip upload page. */
export function needsSlip(result: Pick<TrackResult, "status" | "payment_method" | "payment_proof_status">): boolean {
  return (
    result.status === "pending" &&
    result.payment_method === "bank_transfer" &&
    (result.payment_proof_status === null || result.payment_proof_status === "rejected")
  );
}

/** A short line about the slip for a bank-transfer order, or null (cash on delivery has none). */
export function slipText(result: Pick<TrackResult, "payment_method" | "payment_proof_status">): string | null {
  if (result.payment_method !== "bank_transfer") return null;
  switch (result.payment_proof_status) {
    case null:
      return "We have not received your payment slip yet.";
    case "submitted":
      return "We have your payment slip and will check it.";
    case "approved":
      return "Your payment slip was approved.";
    case "rejected":
      return "Your payment slip could not be accepted. Please upload it again.";
  }
}

export type TrackSummary = {
  statusLabel: string;
  statusText: string;
  fulfilment: string;
  payment: string;
  slip: string | null;
  showSlipLink: boolean;
};

/** Everything the result view prints besides the lines and the timeline. */
export function summarise(result: TrackResult): TrackSummary {
  return {
    statusLabel: statusLabel(result.status),
    statusText: customerStatusText(result.status, result.fulfilment, result.pickup_shop),
    fulfilment: result.fulfilment === "pickup" && result.pickup_shop ? `Pickup from ${result.pickup_shop}` : fulfilmentLabel(result.fulfilment),
    payment: paymentLabel(result.payment_method),
    slip: slipText(result),
    showSlipLink: needsSlip(result),
  };
}
