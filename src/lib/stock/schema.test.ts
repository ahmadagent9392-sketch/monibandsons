import { describe, expect, it } from "vitest";
import {
  adjustInputSchema,
  isRemoval,
  receiveInputSchema,
  thresholdInputSchema,
} from "./schema";

const branchId = "11111111-1111-4111-8111-111111111111";
const productA = "22222222-2222-4222-8222-222222222222";
const productB = "33333333-3333-4333-8333-333333333333";

describe("receiveInputSchema", () => {
  it("accepts lines and normalises quantities and the reference", () => {
    const result = receiveInputSchema.parse({
      branchId,
      reference: "  bill 42  ",
      lines: [
        { productId: productA, quantity: "1,250.500" },
        { productId: productB, quantity: "3" },
      ],
    });
    expect(result.reference).toBe("bill 42");
    expect(result.lines.map((l) => l.quantity)).toEqual(["1250.5", "3"]);
  });

  it("turns an empty reference into null", () => {
    const result = receiveInputSchema.parse({
      branchId,
      reference: "   ",
      lines: [{ productId: productA, quantity: "1" }],
    });
    expect(result.reference).toBeNull();
  });

  it.each(["0", "-1", "1.2345", "abc", ""])("rejects quantity %j", (quantity) => {
    const result = receiveInputSchema.safeParse({
      branchId,
      lines: [{ productId: productA, quantity }],
    });
    expect(result.success).toBe(false);
  });

  it("rejects no lines", () => {
    expect(receiveInputSchema.safeParse({ branchId, lines: [] }).success).toBe(false);
  });

  it("rejects the same product twice", () => {
    const result = receiveInputSchema.safeParse({
      branchId,
      lines: [
        { productId: productA, quantity: "1" },
        { productId: productA, quantity: "2" },
      ],
    });
    expect(result.success).toBe(false);
  });

  it("rejects a missing branch", () => {
    expect(
      receiveInputSchema.safeParse({ branchId: "", lines: [{ productId: productA, quantity: "1" }] })
        .success,
    ).toBe(false);
  });
});

describe("adjustInputSchema", () => {
  const base = { branchId, productId: productA, reason: " damaged " };

  it("accepts a negative and a positive quantity and trims the reason", () => {
    const down = adjustInputSchema.parse({ ...base, quantity: "-2.5" });
    expect(down.quantity).toBe("-2.5");
    expect(down.reason).toBe("damaged");
    expect(adjustInputSchema.parse({ ...base, quantity: "4" }).quantity).toBe("4");
  });

  it.each(["0", "-0", "", "1.2345", "--1"])("rejects quantity %j", (quantity) => {
    expect(adjustInputSchema.safeParse({ ...base, quantity }).success).toBe(false);
  });

  it("requires a reason", () => {
    expect(adjustInputSchema.safeParse({ ...base, quantity: "1", reason: "   " }).success).toBe(
      false,
    );
  });

  it("isRemoval tells removals from additions", () => {
    expect(isRemoval("-2")).toBe(true);
    expect(isRemoval("2")).toBe(false);
  });
});

describe("thresholdInputSchema", () => {
  it("accepts zero and positive minimums", () => {
    expect(
      thresholdInputSchema.parse({ branchId, productId: productA, minQuantity: "0" }).minQuantity,
    ).toBe("0");
    expect(
      thresholdInputSchema.parse({ branchId, productId: productA, minQuantity: "12.5" })
        .minQuantity,
    ).toBe("12.5");
  });

  it.each(["-1", "x", "", "0.0001"])("rejects %j", (minQuantity) => {
    expect(thresholdInputSchema.safeParse({ branchId, productId: productA, minQuantity }).success).toBe(
      false,
    );
  });
});
