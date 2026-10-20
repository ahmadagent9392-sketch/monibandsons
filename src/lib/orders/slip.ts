import { z } from "zod";
import type { StaffRole } from "@/lib/auth/permissions";
import { ORDER_LIMITS, PHONE_PATTERN, type AdminOrderDetail, type PaymentProofStatus } from "./order";

// Bank-transfer slip rules (011). Pure, no I/O. They mirror payment_slip_target,
// submit_payment_proof and review_payment_proof and the bucket limits, so a clean
// form never reaches a database refusal. The database stays the real guard.

export const SLIP_MAX_BYTES = 5 * 1024 * 1024;

export const SLIP_TYPES = [
  { contentType: "image/jpeg", ext: "jpg", label: "JPEG" },
  { contentType: "image/png", ext: "png", label: "PNG" },
  { contentType: "image/webp", ext: "webp", label: "WebP" },
  { contentType: "application/pdf", ext: "pdf", label: "PDF" },
] as const;
export type SlipContentType = (typeof SLIP_TYPES)[number]["contentType"];

/** Shown next to the file chooser. */
export const SLIP_HELP = "A photo (JPEG, PNG, WebP) or a PDF of your payment slip, up to 5 MB.";

const startsWith = (head: Uint8Array, bytes: readonly number[], offset = 0) =>
  head.length >= offset + bytes.length && bytes.every((b, i) => head[offset + i] === b);

/** The type of a file from its first bytes (not its name), or null when it is none of the four. */
export function sniffSlipType(head: Uint8Array): SlipContentType | null {
  if (startsWith(head, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  // "RIFF" <4 size bytes> "WEBP"
  if (startsWith(head, [0x52, 0x49, 0x46, 0x46]) && startsWith(head, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  // "%PDF-"
  if (startsWith(head, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  return null;
}

export type SlipFileCheck =
  | { ok: true; contentType: SlipContentType; ext: string; size: number }
  | { ok: false; error: string };

/** Check an uploaded file by its size and first bytes (011 P3, D4). Pass at least the first 12 bytes. */
export function checkSlipFile(size: number, head: Uint8Array): SlipFileCheck {
  if (size <= 0) return { ok: false, error: "Please choose a file to upload." };
  if (size > SLIP_MAX_BYTES) return { ok: false, error: "That file is too big. The limit is 5 MB." };
  const contentType = sniffSlipType(head);
  if (!contentType) return { ok: false, error: "Please upload a JPEG, PNG, WebP or PDF file." };
  const type = SLIP_TYPES.find((t) => t.contentType === contentType)!;
  return { ok: true, contentType, ext: type.ext, size };
}

export const proofStatusLabel = (status: PaymentProofStatus) =>
  status === "submitted" ? "Waiting for review" : status === "approved" ? "Approved" : "Rejected";

export const isPdf = (contentType: string) => contentType === "application/pdf";

// ---------------------------------------------------------------------------
// Customer upload

const ORDER_NUMBER_PATTERN = /^WEB-\d{4}-\d{6}$/;

/** The order number and phone that find the order (011 P2). Number letters are upper-cased. */
export const slipUploadSchema = z.object({
  number: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => ORDER_NUMBER_PATTERN.test(v), "Enter your order number, like WEB-2026-000123"),
  phone: z
    .string()
    .trim()
    .regex(PHONE_PATTERN, "Enter the phone number you gave when ordering"),
});
export type SlipUploadInput = z.infer<typeof slipUploadSchema>;

export type SlipUploadValues = Record<"number" | "phone", string>;

/** The fields as plain strings (missing = empty). */
export function readSlipValues(formData: FormData): SlipUploadValues {
  const text = (key: keyof SlipUploadValues) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : "";
  };
  return { number: text("number"), phone: text("phone") };
}

export type SlipUploadState =
  | {
      /** Set when the slip was saved. */
      done?: true;
      error?: string;
      fieldErrors?: Partial<Record<"number" | "phone" | "file", string[]>>;
      values?: SlipUploadValues;
    }
  | undefined;

export const SLIP_THANKS = "Thank you. We have your payment slip. We will check it and contact you.";

const UPLOAD_GENERIC = "We could not save your slip. Please try again.";

/**
 * Turn a payment_slip_target / submit_payment_proof error into text for the
 * customer. Every "not this order" case gives the same message, so the page does
 * not reveal whether an order exists (011 P2). Database text is never shown.
 */
export function slipUploadRefusal(
  error: { code?: string; message?: string } | null | undefined,
): { error: string } {
  if (!error || error.code !== "23514" || !error.message?.startsWith("order:")) return { error: UPLOAD_GENERIC };
  switch (error.message.slice("order:".length)) {
    case "slip_not_accepted":
      return {
        error:
          "We could not accept a slip for this order. Check the order number and phone number. If you have already sent a slip, we will contact you.",
      };
    case "bad_slip":
      return { error: "We could not use that file. Please choose it again and retry." };
    default:
      return { error: UPLOAD_GENERIC };
  }
}

/** Where the file goes in the bucket: <orderId>/<uuid>.<ext>. */
export function slipStoragePath(orderId: string, uuid: string, ext: string): string {
  return `${orderId.toLowerCase()}/${uuid.toLowerCase()}.${ext}`;
}

// ---------------------------------------------------------------------------
// Staff review

export type PaymentProof = {
  id: string;
  storagePath: string;
  contentType: string;
  sizeBytes: number;
  status: PaymentProofStatus;
  reviewReason: string | null;
  reviewedAt: string | null;
  createdAt: string;
};

/** The columns the detail page reads from payment_proofs. */
export const PAYMENT_PROOF_COLUMNS = "id, storage_path, content_type, size_bytes, status, review_reason, reviewed_at, created_at";

const proofRow = z.object({
  id: z.uuid(),
  storage_path: z.string(),
  content_type: z.string(),
  size_bytes: z.number().int(),
  status: z.enum(["submitted", "approved", "rejected"]),
  review_reason: z.string().nullable(),
  reviewed_at: z.string().nullable(),
  created_at: z.string(),
});

/** Slips newest first. Throws on an unexpected shape. */
export function mapPaymentProofs(rows: unknown): PaymentProof[] {
  return z
    .array(proofRow)
    .parse(rows ?? [])
    .map((row) => ({
      id: row.id,
      storagePath: row.storage_path,
      contentType: row.content_type,
      sizeBytes: row.size_bytes,
      status: row.status,
      reviewReason: row.review_reason,
      reviewedAt: row.reviewed_at,
      createdAt: row.created_at,
    }))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id));
}

type SlipOrder = Pick<AdminOrderDetail, "status" | "paymentMethod" | "branchId" | "paymentProofStatus">;

export type SlipPermissions = {
  /** Show the "Payment slip" section. */
  canView: boolean;
  /** Show Approve and Reject (011 P6). */
  canReview: boolean;
};

/**
 * What a person sees of an order's slip (011 D3, P6). Presentation only:
 * review_payment_proof and the storage policy re-check role and branch. A
 * branch_manager acts only on orders of their own shops (a delivery order with no
 * branch yet is open to any manager). online_staff may look but not review.
 */
export function slipPermissions(order: SlipOrder, role: StaffRole, branchIds: readonly string[]): SlipPermissions {
  const none = { canView: false, canReview: false };
  if (order.paymentMethod !== "bank_transfer") return none;
  if (role !== "owner" && role !== "branch_manager" && role !== "online_staff") return none;
  if (role === "branch_manager" && order.branchId !== null && !branchIds.includes(order.branchId)) return none;
  const canReview =
    (role === "owner" || role === "branch_manager") &&
    order.status === "pending" &&
    order.paymentProofStatus === "submitted";
  return { canView: true, canReview };
}

/** The form behind Approve / Reject. An empty reason becomes null. */
export const reviewPaymentSchema = z.object({
  orderId: z.uuid(),
  decision: z.enum(["approved", "rejected"]),
  reason: z
    .string()
    .trim()
    .max(ORDER_LIMITS.reason, `Use at most ${ORDER_LIMITS.reason} characters`)
    .transform((v) => (v === "" ? null : v)),
});
export type ReviewPaymentInput = z.infer<typeof reviewPaymentSchema>;

/** The arguments of review_payment_proof. */
export function toReviewArgs(input: ReviewPaymentInput) {
  return { p_order_id: input.orderId, p_decision: input.decision, p_reason: input.reason };
}

export type ReviewFormValues = Record<"orderId" | "decision" | "reason", string>;

/** The fields as plain strings (missing = empty). Textarea line breaks (CRLF) become a single newline. */
export function readReviewValues(formData: FormData): ReviewFormValues {
  const text = (key: keyof ReviewFormValues) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : "";
  };
  return { orderId: text("orderId"), decision: text("decision"), reason: text("reason").replace(/\r\n?/g, "\n") };
}

export type ReviewFormState =
  | {
      /** Set when the decision was saved. */
      done?: "approved" | "rejected";
      error?: string;
      field?: "reason";
    }
  | undefined;

const REVIEW_GENERIC = "We could not save your decision. Please try again.";

/** Turn a review_payment_proof error into plain text. Database text is never shown. */
export function reviewRefusal(
  error: { code?: string; message?: string } | null | undefined,
): { error: string; field?: "reason" } {
  if (!error) return { error: REVIEW_GENERIC };
  if (error.code === "42501") return { error: "You are not allowed to review payment slips for this order." };
  if (error.code !== "23514" || !error.message?.startsWith("order:")) return { error: REVIEW_GENERIC };
  switch (error.message.slice("order:".length)) {
    case "not_found":
      return { error: "This order could not be found." };
    case "bad_transition":
      return { error: "This slip has already been reviewed or the order has changed. Reload the page." };
    case "bad_reason":
      return { error: `Use at most ${ORDER_LIMITS.reason} characters.`, field: "reason" };
    case "bad_decision":
      return { error: "Choose Approve or Reject." };
    default:
      return { error: REVIEW_GENERIC };
  }
}
