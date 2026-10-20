import { describe, expect, it } from "vitest";
import type { StaffRole } from "@/lib/auth/permissions";
import {
  checkSlipFile,
  isPdf,
  mapPaymentProofs,
  proofStatusLabel,
  readReviewValues,
  readSlipValues,
  reviewPaymentSchema,
  reviewRefusal,
  SLIP_MAX_BYTES,
  slipPermissions,
  slipStoragePath,
  slipUploadRefusal,
  slipUploadSchema,
  sniffSlipType,
  toReviewArgs,
} from "./slip";

const bytes = (...values: number[]) => Uint8Array.from(values);
const pad = (head: number[], length = 16) => Uint8Array.from([...head, ...new Array(Math.max(0, length - head.length)).fill(0)]);

const JPEG = pad([0xff, 0xd8, 0xff, 0xe0]);
const PNG = pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WEBP = pad([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]);
const PDF = pad([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
const ID = "11111111-1111-4111-8111-111111111111";

describe("sniffSlipType", () => {
  it("knows the four allowed types by their first bytes", () => {
    expect(sniffSlipType(JPEG)).toBe("image/jpeg");
    expect(sniffSlipType(PNG)).toBe("image/png");
    expect(sniffSlipType(WEBP)).toBe("image/webp");
    expect(sniffSlipType(PDF)).toBe("application/pdf");
  });

  it("refuses everything else, including text, HTML, GIF, RIFF that is not WebP and short input", () => {
    expect(sniffSlipType(new TextEncoder().encode("<html><script>alert(1)</script></html>"))).toBeNull();
    expect(sniffSlipType(new TextEncoder().encode("GIF89a......"))).toBeNull();
    expect(sniffSlipType(pad([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x41, 0x56, 0x45]))).toBeNull(); // WAVE
    expect(sniffSlipType(bytes())).toBeNull();
    expect(sniffSlipType(bytes(0xff, 0xd8))).toBeNull();
    expect(sniffSlipType(bytes(0x52, 0x49, 0x46, 0x46))).toBeNull();
    expect(sniffSlipType(bytes(0x25, 0x50, 0x44, 0x46))).toBeNull(); // "%PDF" without the dash
  });
});

describe("checkSlipFile", () => {
  it.each([
    ["JPEG", JPEG, "image/jpeg", "jpg"],
    ["PNG", PNG, "image/png", "png"],
    ["WebP", WEBP, "image/webp", "webp"],
    ["PDF", PDF, "application/pdf", "pdf"],
  ])("accepts a %s and picks the extension from the bytes", (_name, head, contentType, ext) => {
    expect(checkSlipFile(1234, head)).toEqual({ ok: true, contentType, ext, size: 1234 });
  });

  it("accepts exactly 5 MB and one byte, and refuses one byte over", () => {
    expect(checkSlipFile(1, PNG)).toMatchObject({ ok: true });
    expect(checkSlipFile(SLIP_MAX_BYTES, PNG)).toMatchObject({ ok: true });
    expect(checkSlipFile(SLIP_MAX_BYTES + 1, PNG)).toEqual({ ok: false, error: "That file is too big. The limit is 5 MB." });
  });

  it("refuses an empty file", () => {
    expect(checkSlipFile(0, PNG)).toEqual({ ok: false, error: "Please choose a file to upload." });
  });

  it("refuses a renamed file: a text or HTML file called slip.png", () => {
    const html = new TextEncoder().encode("<!doctype html><html></html>");
    expect(checkSlipFile(html.length, html)).toEqual({ ok: false, error: "Please upload a JPEG, PNG, WebP or PDF file." });
  });
});

describe("proofStatusLabel", () => {
  it("labels the three states", () => {
    expect(proofStatusLabel("submitted")).toBe("Waiting for review");
    expect(proofStatusLabel("approved")).toBe("Approved");
    expect(proofStatusLabel("rejected")).toBe("Rejected");
  });
});

describe("isPdf", () => {
  it("is true only for application/pdf", () => {
    expect(isPdf("application/pdf")).toBe(true);
    expect(isPdf("image/png")).toBe(false);
  });
});

describe("slipStoragePath", () => {
  it("is <orderId>/<uuid>.<ext> in lower case", () => {
    expect(slipStoragePath("AAAAAAAA-1111-4111-8111-111111111111", "BBBBBBBB-2222-4222-8222-222222222222", "png")).toBe(
      "aaaaaaaa-1111-4111-8111-111111111111/bbbbbbbb-2222-4222-8222-222222222222.png",
    );
  });
});

describe("slipUploadSchema", () => {
  it("accepts an order number and a phone, trimming and upper-casing the number", () => {
    expect(slipUploadSchema.parse({ number: " web-2026-000123 ", phone: " 0300-1234567 " })).toEqual({
      number: "WEB-2026-000123",
      phone: "0300-1234567",
    });
  });

  it.each(["", "WEB-2026-123", "WEB-26-000123", "ORDER-2026-000123", "WEB-2026-0001234", "WEB 2026 000123"])(
    "refuses the order number %j",
    (number) => {
      const result = slipUploadSchema.safeParse({ number, phone: "0300 1234567" });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].path).toEqual(["number"]);
    },
  );

  it.each(["", "12345", "abc defg hij", "0".repeat(21)])("refuses the phone %j", (phone) => {
    const result = slipUploadSchema.safeParse({ number: "WEB-2026-000123", phone });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["phone"]);
  });

  it("reads the form fields as plain strings, missing = empty", () => {
    const form = new FormData();
    form.set("number", "WEB-2026-000123");
    form.set("file", new Blob(["x"]));
    expect(readSlipValues(form)).toEqual({ number: "WEB-2026-000123", phone: "" });
  });
});

describe("slipUploadRefusal", () => {
  const same = slipUploadRefusal({ code: "23514", message: "order:slip_not_accepted" });

  it("gives one message for every order-side miss and never database text", () => {
    expect(same.error).toMatch(/order number and phone number/);
    expect(same.error).not.toMatch(/order:|slip_not_accepted/);
  });

  it("maps a bad file reference", () => {
    expect(slipUploadRefusal({ code: "23514", message: "order:bad_slip" }).error).toMatch(/could not use that file/);
  });

  it("falls back to a general message for anything else", () => {
    for (const error of [
      null,
      undefined,
      {},
      { code: "42501", message: "permission denied" },
      { code: "23514", message: "something else" },
      { code: "23514", message: "order:unknown_code" },
      { code: "08006", message: "connection failure" },
    ]) {
      expect(slipUploadRefusal(error).error).toBe("We could not save your slip. Please try again.");
    }
  });
});

describe("mapPaymentProofs", () => {
  const row = (over: Record<string, unknown>) => ({
    id: ID,
    storage_path: `${ID}/a.png`,
    content_type: "image/png",
    size_bytes: 100,
    status: "submitted",
    review_reason: null,
    reviewed_at: null,
    created_at: "2026-10-20T10:00:00+00:00",
    ...over,
  });

  it("maps the columns and lists the newest slip first", () => {
    const older = row({ id: "22222222-2222-4222-8222-222222222222", status: "rejected", review_reason: "Blurry", reviewed_at: "2026-10-20T11:00:00+00:00", created_at: "2026-10-20T09:00:00+00:00" });
    const newer = row({ created_at: "2026-10-20T12:00:00+00:00" });
    const mapped = mapPaymentProofs([older, newer]);
    expect(mapped.map((p) => p.id)).toEqual([ID, "22222222-2222-4222-8222-222222222222"]);
    expect(mapped[1]).toEqual({
      id: "22222222-2222-4222-8222-222222222222",
      storagePath: `${ID}/a.png`,
      contentType: "image/png",
      sizeBytes: 100,
      status: "rejected",
      reviewReason: "Blurry",
      reviewedAt: "2026-10-20T11:00:00+00:00",
      createdAt: "2026-10-20T09:00:00+00:00",
    });
  });

  it("treats null as no rows and throws on an unexpected shape", () => {
    expect(mapPaymentProofs(null)).toEqual([]);
    expect(mapPaymentProofs([])).toEqual([]);
    expect(() => mapPaymentProofs([row({ status: "paid" })])).toThrow();
    expect(() => mapPaymentProofs([row({ id: "nope" })])).toThrow();
    expect(() => mapPaymentProofs("rows")).toThrow();
  });
});

describe("slipPermissions", () => {
  const SHOP = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const order = (over: Partial<Parameters<typeof slipPermissions>[0]> = {}) => ({
    status: "pending" as const,
    paymentMethod: "bank_transfer" as const,
    branchId: SHOP as string | null,
    paymentProofStatus: "submitted" as "submitted" | "approved" | "rejected" | null,
    ...over,
  });
  const perms = (o: ReturnType<typeof order>, role: StaffRole, branches: string[] = [SHOP]) =>
    slipPermissions(o, role, branches);

  it("owner and branch_manager view and review a submitted slip on a Pending order", () => {
    expect(perms(order(), "owner", [])).toEqual({ canView: true, canReview: true });
    expect(perms(order(), "branch_manager")).toEqual({ canView: true, canReview: true });
  });

  it("online_staff views but never reviews", () => {
    expect(perms(order(), "online_staff")).toEqual({ canView: true, canReview: false });
  });

  it("cashier sees nothing", () => {
    expect(perms(order(), "cashier")).toEqual({ canView: false, canReview: false });
  });

  it("nothing for a COD order", () => {
    for (const role of ["owner", "branch_manager", "online_staff"] as const) {
      expect(perms(order({ paymentMethod: "cod", paymentProofStatus: null }), role)).toEqual({ canView: false, canReview: false });
    }
  });

  it("review needs the flag to be submitted and the order to be Pending", () => {
    for (const flag of [null, "approved", "rejected"] as const) {
      expect(perms(order({ paymentProofStatus: flag }), "owner")).toEqual({ canView: true, canReview: false });
    }
    for (const status of ["confirmed", "processing", "ready", "dispatched", "completed", "cancelled"] as const) {
      expect(perms(order({ status }), "owner")).toEqual({ canView: true, canReview: false });
    }
  });

  it("a manager sees only their own shops; a delivery order with no branch is open to any manager", () => {
    expect(perms(order({ branchId: OTHER }), "branch_manager")).toEqual({ canView: false, canReview: false });
    expect(perms(order({ branchId: OTHER }), "branch_manager", [])).toEqual({ canView: false, canReview: false });
    expect(perms(order({ branchId: null }), "branch_manager", [])).toEqual({ canView: true, canReview: true });
    expect(perms(order({ branchId: OTHER }), "owner", [])).toEqual({ canView: true, canReview: true });
    expect(perms(order({ branchId: OTHER }), "online_staff", [])).toEqual({ canView: true, canReview: false });
  });
});

describe("reviewPaymentSchema", () => {
  it("accepts approve and reject; an empty reason becomes null and a reason is trimmed", () => {
    expect(reviewPaymentSchema.parse({ orderId: ID, decision: "approved", reason: "  " })).toEqual({
      orderId: ID,
      decision: "approved",
      reason: null,
    });
    expect(reviewPaymentSchema.parse({ orderId: ID, decision: "rejected", reason: " Too dark " }).reason).toBe("Too dark");
  });

  it("refuses other decisions, a bad id and a reason over 500 characters; accepts exactly 500", () => {
    expect(reviewPaymentSchema.safeParse({ orderId: ID, decision: "submitted", reason: "" }).success).toBe(false);
    expect(reviewPaymentSchema.safeParse({ orderId: ID, decision: "", reason: "" }).success).toBe(false);
    expect(reviewPaymentSchema.safeParse({ orderId: "nope", decision: "approved", reason: "" }).success).toBe(false);
    expect(reviewPaymentSchema.safeParse({ orderId: ID, decision: "rejected", reason: "x".repeat(501) }).success).toBe(false);
    expect(reviewPaymentSchema.safeParse({ orderId: ID, decision: "rejected", reason: "x".repeat(500) }).success).toBe(true);
  });

  it("builds the arguments of review_payment_proof", () => {
    expect(toReviewArgs({ orderId: ID, decision: "rejected", reason: "Blurry" })).toEqual({
      p_order_id: ID,
      p_decision: "rejected",
      p_reason: "Blurry",
    });
  });

  it("reads the form fields, turning CRLF into a newline", () => {
    const form = new FormData();
    form.set("orderId", ID);
    form.set("decision", "rejected");
    form.set("reason", "a\r\nb");
    expect(readReviewValues(form)).toEqual({ orderId: ID, decision: "rejected", reason: "a\nb" });
    expect(readReviewValues(new FormData())).toEqual({ orderId: "", decision: "", reason: "" });
  });
});

describe("reviewRefusal", () => {
  it("maps role refusals", () => {
    expect(reviewRefusal({ code: "42501", message: "Not allowed to review payment slips" }).error).toMatch(/not allowed/);
  });

  it.each([
    ["not_found", /could not be found/],
    ["bad_transition", /already been reviewed/],
    ["bad_reason", /at most 500/],
    ["bad_decision", /Approve or Reject/],
  ])("maps order:%s", (code, pattern) => {
    expect(reviewRefusal({ code: "23514", message: `order:${code}` }).error).toMatch(pattern);
  });

  it("points a reason problem at the reason box", () => {
    expect(reviewRefusal({ code: "23514", message: "order:bad_reason" }).field).toBe("reason");
  });

  it("never shows database text", () => {
    for (const error of [null, undefined, {}, { code: "23514", message: "order:mystery" }, { code: "XX000", message: "boom" }]) {
      expect(reviewRefusal(error).error).toBe("We could not save your decision. Please try again.");
    }
  });
});
