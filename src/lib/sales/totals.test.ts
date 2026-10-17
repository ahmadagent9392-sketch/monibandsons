import { describe, expect, it } from "vitest";
import { computeTotals, lineTotalPaisa } from "./totals";

describe("lineTotalPaisa (half-up to 1 paisa)", () => {
  it.each([
    // The cases tests/rls/create_invoice.rls.test.ts checks against the database.
    ["1.5", 333, 500], // 499.5 -> 500
    ["0.003", 333, 1], // 0.999 -> 1
    ["0.001", 333, 0], // 0.333 -> 0
    ["2", 1000, 2000],
    ["1.25", 333, 416], // 416.25 -> 416
    // Exactly half rounds up, just below half rounds down.
    ["0.5", 1, 1], // 0.5 -> 1
    ["0.499", 1, 0],
    ["0.5", 333, 167], // 166.5 -> 167
    ["2.5", 1, 3], // 2.5 -> 3 (not banker's rounding)
    ["3.5", 1, 4],
    // Edges.
    ["0", 1000, 0],
    ["5", 0, 0],
    ["1", 123456789, 123456789],
    ["999999999.999", 1, 1000000000],
  ])("%s x %i paisa = %i", (quantity, price, expected) => {
    expect(lineTotalPaisa(quantity, price)).toBe(expected);
  });

  it("is exact where floats are not", () => {
    // 0.1 + 0.2 style traps: 1.005 x 100000 in floats is 100499.99999999999.
    expect(lineTotalPaisa("1.005", 100000)).toBe(100500);
    expect(lineTotalPaisa("0.145", 1000)).toBe(145);
  });

  it.each(["", "abc", "-1", "1.2345", ".5", "1e3", "1,5", " 1", "1 "])(
    "returns null for the quantity %j",
    (quantity) => {
      expect(lineTotalPaisa(quantity, 100)).toBeNull();
    },
  );

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])(
    "returns null for the price %s",
    (price) => {
      expect(lineTotalPaisa("1", price)).toBeNull();
    },
  );

  it("returns null instead of an unsafe integer", () => {
    expect(lineTotalPaisa("999999999.999", Number.MAX_SAFE_INTEGER)).toBeNull();
  });
});

describe("computeTotals", () => {
  const lines = [
    { quantity: "2", unitPricePaisa: 1000 }, // 2000
    { quantity: "1.5", unitPricePaisa: 333 }, // 500
  ];

  it("sums rounded lines, subtracts the discount, and gives change", () => {
    // Same figures as the RLS test "computes subtotal, discount and total".
    expect(computeTotals(lines, 300, 3000)).toEqual({
      lineTotals: [2000, 500],
      subtotalPaisa: 2500,
      discountPaisa: 300,
      totalPaisa: 2200,
      discountTooLarge: false,
      cashShort: false,
      changePaisa: 800,
    });
  });

  it("rounds each line on its own before summing", () => {
    const result = computeTotals(
      [
        { quantity: "0.003", unitPricePaisa: 333 }, // 1
        { quantity: "2", unitPricePaisa: 1000 }, // 2000
      ],
      0,
      null,
    );
    expect(result?.subtotalPaisa).toBe(2001);
    // Summing first would give round(2000.999) = 2001 too, so also pin a case that differs:
    const differs = computeTotals(
      [
        { quantity: "0.5", unitPricePaisa: 1 },
        { quantity: "0.5", unitPricePaisa: 1 },
      ],
      0,
      null,
    );
    expect(differs?.lineTotals).toEqual([1, 1]);
    expect(differs?.subtotalPaisa).toBe(2); // not round(0.5 + 0.5) = 1
  });

  it("has no change until cash is entered", () => {
    const result = computeTotals(lines, 0, null);
    expect(result?.cashShort).toBe(false);
    expect(result?.changePaisa).toBeNull();
  });

  it("accepts cash exactly equal to the total (change 0)", () => {
    const result = computeTotals(lines, 0, 2500);
    expect(result?.cashShort).toBe(false);
    expect(result?.changePaisa).toBe(0);
  });

  it("flags cash below the total and gives no change", () => {
    const result = computeTotals(lines, 0, 2499);
    expect(result?.cashShort).toBe(true);
    expect(result?.changePaisa).toBeNull();
  });

  it("allows a discount equal to the subtotal (free sale)", () => {
    const result = computeTotals(lines, 2500, 0);
    expect(result).toMatchObject({ totalPaisa: 0, discountTooLarge: false, cashShort: false, changePaisa: 0 });
  });

  it("flags a discount above the subtotal and gives no change", () => {
    const result = computeTotals(lines, 2501, 5000);
    expect(result?.discountTooLarge).toBe(true);
    expect(result?.totalPaisa).toBe(-1);
    expect(result?.changePaisa).toBeNull();
  });

  it("handles an empty cart", () => {
    expect(computeTotals([], 0, null)).toMatchObject({ lineTotals: [], subtotalPaisa: 0, totalPaisa: 0 });
  });

  it("returns null when a line cannot be priced", () => {
    expect(computeTotals([{ quantity: "abc", unitPricePaisa: 100 }], 0, null)).toBeNull();
    expect(computeTotals([{ quantity: "1", unitPricePaisa: -5 }], 0, null)).toBeNull();
  });

  it.each([-1, 1.5, Number.NaN])("returns null for the discount %s", (discount) => {
    expect(computeTotals(lines, discount, null)).toBeNull();
  });

  it.each([-1, 1.5, Number.NaN])("returns null for the cash %s", (cash) => {
    expect(computeTotals(lines, 0, cash)).toBeNull();
  });

  it("returns null when the sum would leave the safe-integer range", () => {
    const big = { quantity: "1", unitPricePaisa: Number.MAX_SAFE_INTEGER };
    expect(computeTotals([big, big], 0, null)).toBeNull();
  });
});
