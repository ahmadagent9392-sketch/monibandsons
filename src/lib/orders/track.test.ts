import { describe, expect, it } from "vitest";
import { ORDER_STATUSES, type OrderStatus } from "./order";
import {
  customerStatusText,
  formatTrackTime,
  initialTrackNumber,
  needsSlip,
  parseTrackResult,
  readTrackValues,
  slipText,
  summarise,
  TRACK_NOT_FOUND,
  trackHref,
  trackInputSchema,
  trackRefusal,
  type TrackResult,
} from "./track";

const result = (over: Partial<TrackResult> = {}): TrackResult => ({
  number: "WEB-2026-000123",
  status: "pending",
  fulfilment: "pickup",
  payment_method: "cod",
  payment_proof_status: null,
  created_at: "2026-10-21T10:00:00Z",
  total_paisa: 3000,
  pickup_shop: "Main Shop",
  lines: [{ name: "Cement", unit: "bag", unit_price_paisa: 1500, quantity: 2, line_total_paisa: 3000 }],
  history: [{ status: "pending", at: "2026-10-21T10:00:00Z" }],
  ...over,
});

describe("trackInputSchema", () => {
  it("trims, upper-cases the number and keeps the phone as typed", () => {
    expect(trackInputSchema.parse({ number: " web-2026-000123 ", phone: " 0300 1234567 " })).toEqual({
      number: "WEB-2026-000123",
      phone: "0300 1234567",
    });
  });

  it("does not check the number format (a typo is just not found)", () => {
    expect(trackInputSchema.safeParse({ number: "hello", phone: "x" }).success).toBe(true);
  });

  it("refuses empty and very long fields", () => {
    expect(trackInputSchema.safeParse({ number: "", phone: "0300" }).success).toBe(false);
    expect(trackInputSchema.safeParse({ number: "WEB", phone: "  " }).success).toBe(false);
    expect(trackInputSchema.safeParse({ number: "W".repeat(41), phone: "0300" }).success).toBe(false);
    expect(trackInputSchema.safeParse({ number: "WEB", phone: "0".repeat(41) }).success).toBe(false);
  });
});

describe("readTrackValues", () => {
  it("reads strings and treats missing or file values as empty", () => {
    const data = new FormData();
    data.set("number", "WEB-1");
    data.set("phone", new File(["x"], "x.txt"));
    expect(readTrackValues(data)).toEqual({ number: "WEB-1", phone: "" });
  });
});

describe("initialTrackNumber and trackHref", () => {
  it("uses only a well-formed number from the link", () => {
    expect(initialTrackNumber("WEB-2026-000123")).toBe("WEB-2026-000123");
    expect(initialTrackNumber(" web-2026-000123 ")).toBe("WEB-2026-000123");
    expect(initialTrackNumber(["WEB-2026-000123", "x"])).toBe("WEB-2026-000123");
    for (const bad of [undefined, "", "hello", "WEB-2026-12", "<script>", []]) expect(initialTrackNumber(bad)).toBe("");
  });

  it("builds a link that holds the number and never a phone", () => {
    expect(trackHref("WEB-2026-000123")).toBe("/track?number=WEB-2026-000123");
    expect(trackHref("WEB-2026-000123")).not.toContain("phone");
  });
});

describe("formatTrackTime", () => {
  it("shows Pakistan time", () => {
    expect(formatTrackTime("2026-10-21T10:00:00Z").toLowerCase()).toBe("21 oct 2026, 03:00 pm");
  });
});

describe("parseTrackResult", () => {
  it("accepts the function's answer and rejects odd shapes", () => {
    expect(parseTrackResult(result())).toEqual(result());
    expect(parseTrackResult({ ...result(), status: "shipped" })).toBeNull();
    expect(parseTrackResult({ ...result(), total_paisa: 1.5 })).toBeNull();
    expect(parseTrackResult(null)).toBeNull();
    expect(parseTrackResult("x")).toBeNull();
  });
});

describe("trackRefusal", () => {
  it("gives the not-found text only for the not-found refusal", () => {
    expect(trackRefusal({ code: "23514", message: "order:track_not_found" }).error).toBe(TRACK_NOT_FOUND);
    for (const error of [
      { code: "23514", message: "order:something_else" },
      { code: "42501", message: "order:track_not_found" },
      { code: "XX000", message: "boom" },
      null,
      undefined,
    ]) {
      const text = trackRefusal(error).error;
      expect(text).not.toBe(TRACK_NOT_FOUND);
      expect(text).not.toContain("boom");
    }
  });
});

describe("customerStatusText", () => {
  it("has a sentence for every status, pickup and delivery, and never an empty one", () => {
    for (const { value } of ORDER_STATUSES) {
      for (const fulfilment of ["pickup", "delivery"] as const) {
        expect(customerStatusText(value, fulfilment, "Main Shop").length).toBeGreaterThan(10);
      }
    }
  });

  it("names the shop for a Ready pickup and not for Ready delivery", () => {
    expect(customerStatusText("ready", "pickup", "Main Shop")).toContain("Main Shop");
    expect(customerStatusText("ready", "pickup", null)).toContain("shop");
    expect(customerStatusText("ready", "delivery", "Main Shop")).not.toContain("Main Shop");
  });

  it("tells a cancelled customer to contact us without a reason", () => {
    expect(customerStatusText("cancelled", "delivery", null)).toContain("contact us");
  });

  it("says collected or delivered when Completed", () => {
    expect(customerStatusText("completed", "pickup", null)).toContain("collected");
    expect(customerStatusText("completed", "delivery", null)).toContain("delivered");
  });
});

describe("slip wording", () => {
  const cases: [OrderStatus, "cod" | "bank_transfer", TrackResult["payment_proof_status"], boolean][] = [
    ["pending", "bank_transfer", null, true],
    ["pending", "bank_transfer", "rejected", true],
    ["pending", "bank_transfer", "submitted", false],
    ["pending", "bank_transfer", "approved", false],
    ["pending", "cod", null, false],
    ["confirmed", "bank_transfer", "approved", false],
    ["cancelled", "bank_transfer", null, false],
    ["cancelled", "bank_transfer", "rejected", false],
  ];

  it.each(cases)("link for %s %s %s is %s", (status, payment_method, payment_proof_status, link) => {
    expect(needsSlip({ status, payment_method, payment_proof_status })).toBe(link);
  });

  it("has a slip line for bank transfer only", () => {
    expect(slipText({ payment_method: "cod", payment_proof_status: null })).toBeNull();
    expect(slipText({ payment_method: "bank_transfer", payment_proof_status: null })).toContain("not received");
    expect(slipText({ payment_method: "bank_transfer", payment_proof_status: "submitted" })).toContain("check");
    expect(slipText({ payment_method: "bank_transfer", payment_proof_status: "approved" })).toContain("approved");
    expect(slipText({ payment_method: "bank_transfer", payment_proof_status: "rejected" })).toContain("upload it again");
  });
});

describe("summarise", () => {
  it("collects the labels the view prints", () => {
    expect(summarise(result({ status: "ready" }))).toMatchObject({
      statusLabel: "Ready",
      fulfilment: "Pickup from Main Shop",
      payment: "Cash on delivery",
      slip: null,
      showSlipLink: false,
    });
    expect(summarise(result({ fulfilment: "delivery", pickup_shop: null })).fulfilment).toBe("Delivery");
    expect(summarise(result({ payment_method: "bank_transfer" }))).toMatchObject({
      payment: "Bank transfer",
      showSlipLink: true,
    });
  });
});
