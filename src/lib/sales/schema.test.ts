import { describe, expect, it } from "vitest";
import { saleInputSchema, toCreateInvoiceArgs } from "./schema";

const branchId = "11111111-1111-4111-8111-111111111111";
const productA = "22222222-2222-4222-8222-222222222222";
const productB = "33333333-3333-4333-8333-333333333333";

const valid = {
  branchId,
  lines: [{ productId: productA, quantity: "1" }],
  cashReceived: "1000",
};

describe("saleInputSchema", () => {
  it("accepts a sale and normalises quantities, money and text", () => {
    const result = saleInputSchema.parse({
      branchId,
      lines: [
        { productId: productA, quantity: "1,250.500" },
        { productId: productB, quantity: " 3 " },
      ],
      discount: "50.5",
      cashReceived: "1,500",
      customerName: "  Ali  ",
      customerPhone: " 0300-1234567 ",
    });
    expect(result).toEqual({
      branchId,
      lines: [
        { productId: productA, quantity: "1250.5" },
        { productId: productB, quantity: "3" },
      ],
      discount: 5050,
      cashReceived: 150000,
      customerName: "Ali",
      customerPhone: "0300-1234567",
    });
  });

  it("turns blank customer fields into null", () => {
    const result = saleInputSchema.parse({ ...valid, customerName: "  ", customerPhone: "" });
    expect(result.customerName).toBeNull();
    expect(result.customerPhone).toBeNull();
  });

  describe("discount", () => {
    it("is zero when the field is absent (the cashier form has no discount box)", () => {
      expect(saleInputSchema.parse(valid).discount).toBe(0);
    });

    it("is zero when the box is empty", () => {
      expect(saleInputSchema.parse({ ...valid, discount: "  " }).discount).toBe(0);
    });

    it.each([
      ["50", 5000],
      ["50.5", 5050],
      ["0", 0],
      ["1,234.50", 123450],
    ])("parses %j as %i paisa", (discount, paisa) => {
      expect(saleInputSchema.parse({ ...valid, discount }).discount).toBe(paisa);
    });

    it.each(["-5", "1.234", "Rs 5", "abc", "1,2,3"])("rejects %j", (discount) => {
      const result = saleInputSchema.safeParse({ ...valid, discount });
      expect(result.success).toBe(false);
    });
  });

  describe("cashReceived", () => {
    it("is required", () => {
      expect(saleInputSchema.safeParse({ ...valid, cashReceived: "" }).success).toBe(false);
      expect(saleInputSchema.safeParse({ ...valid, cashReceived: undefined }).success).toBe(false);
    });

    it("may be zero (a fully discounted sale)", () => {
      expect(saleInputSchema.parse({ ...valid, cashReceived: "0" }).cashReceived).toBe(0);
    });

    it.each(["-1", "1.234", "abc"])("rejects %j", (cashReceived) => {
      expect(saleInputSchema.safeParse({ ...valid, cashReceived }).success).toBe(false);
    });
  });

  describe("lines", () => {
    it.each(["0", "0.000", "-1", "1.2345", "abc", ""])("rejects quantity %j", (quantity) => {
      const result = saleInputSchema.safeParse({
        ...valid,
        lines: [{ productId: productA, quantity }],
      });
      expect(result.success).toBe(false);
    });

    it("needs at least one line", () => {
      expect(saleInputSchema.safeParse({ ...valid, lines: [] }).success).toBe(false);
    });

    it("rejects the same product twice", () => {
      const result = saleInputSchema.safeParse({
        ...valid,
        lines: [
          { productId: productA, quantity: "1" },
          { productId: productA, quantity: "2" },
        ],
      });
      expect(result.success).toBe(false);
    });

    it("rejects a product id that is not a uuid", () => {
      const result = saleInputSchema.safeParse({
        ...valid,
        lines: [{ productId: "nope", quantity: "1" }],
      });
      expect(result.success).toBe(false);
    });

    it("rejects more than 200 lines", () => {
      const lines = Array.from({ length: 201 }, (_, i) => ({
        productId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
        quantity: "1",
      }));
      expect(saleInputSchema.safeParse({ ...valid, lines }).success).toBe(false);
    });
  });

  it("rejects a branch id that is not a uuid", () => {
    expect(saleInputSchema.safeParse({ ...valid, branchId: "nope" }).success).toBe(false);
  });

  it("rejects an over-long customer name or phone (the database limits are 100 and 30)", () => {
    expect(saleInputSchema.safeParse({ ...valid, customerName: "a".repeat(101) }).success).toBe(false);
    expect(saleInputSchema.safeParse({ ...valid, customerPhone: "1".repeat(31) }).success).toBe(false);
    expect(saleInputSchema.safeParse({ ...valid, customerName: "a".repeat(100) }).success).toBe(true);
  });

  it("rejects a customer phone that is not a phone number (QA-01)", () => {
    for (const phone of ["abc", "123", "0300 12345x7"]) {
      expect(saleInputSchema.safeParse({ ...valid, customerPhone: phone }).success, phone).toBe(false);
    }
    expect(saleInputSchema.safeParse({ ...valid, customerPhone: "+92 300 1234567" }).success).toBe(true);
  });

  it("ignores a price sent by the client: prices never come from the form", () => {
    const result = saleInputSchema.parse({
      ...valid,
      lines: [{ productId: productA, quantity: "1", unitPricePaisa: 1, price: 1 }],
    });
    expect(result.lines[0]).toEqual({ productId: productA, quantity: "1" });
  });
});

describe("toCreateInvoiceArgs", () => {
  it("maps to the create_invoice parameter names", () => {
    const input = saleInputSchema.parse({
      branchId,
      lines: [{ productId: productA, quantity: "1.5" }],
      discount: "10",
      cashReceived: "100",
      customerName: "Ali",
    });
    expect(toCreateInvoiceArgs(input)).toEqual({
      p_branch_id: branchId,
      p_lines: [{ product_id: productA, quantity: "1.5" }],
      p_discount_paisa: 1000,
      p_cash_received_paisa: 10000,
      p_customer_name: "Ali",
      p_customer_phone: null,
    });
  });
});
