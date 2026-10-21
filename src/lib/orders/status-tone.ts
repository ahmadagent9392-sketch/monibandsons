import type { PaymentProofStatus } from "./order";

// Which colour family a status badge uses (UI-01 P5). Presentation only; the
// statuses and their meaning are decided in docs/domain.md and the order RPCs.
export type StatusTone = "neutral" | "info" | "success" | "warning" | "danger";

const ORDER_TONES: Record<string, StatusTone> = {
  pending: "warning",
  confirmed: "info",
  processing: "info",
  ready: "info",
  dispatched: "info",
  completed: "success",
  cancelled: "danger",
};

const SLIP_TONES: Record<PaymentProofStatus, StatusTone> = {
  submitted: "warning",
  approved: "success",
  rejected: "danger",
};

/** Tone of an order status. An unknown value is neutral, never an error. */
export const orderStatusTone = (status: string): StatusTone => ORDER_TONES[status] ?? "neutral";

export const slipStatusTone = (status: PaymentProofStatus): StatusTone => SLIP_TONES[status] ?? "neutral";
