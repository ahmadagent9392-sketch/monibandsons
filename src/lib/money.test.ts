import { describe, expect, it } from "vitest";
import { formatPaisa, paisaToRupeesInput, parseRupeesToPaisa } from "./money";

describe("parseRupeesToPaisa", () => {
  it.each([
    ["0", 0],
    ["5", 500],
    ["5.5", 550],
    ["5.05", 505],
    ["1234.50", 123450],
    ["1,234.50", 123450],
    ["1,234,567", 123456700],
    ["  99.99 ", 9999],
    [".5", 50],
    ["0.1", 10],
    ["19.99", 1999],
    ["0.29", 29],
  ])("%j -> %j", (input, paisa) => {
    expect(parseRupeesToPaisa(input)).toBe(paisa);
  });

  it.each([
    "",
    "   ",
    ".",
    "-5",
    "+5",
    "1.234",
    "1.",
    "1,2,3",
    "12,34",
    ",500",
    "Rs 5",
    "5 rupees",
    "1e3",
    "abc",
    "1..5",
    "1.2.3",
  ])("rejects %j", (input) => {
    expect(parseRupeesToPaisa(input)).toBeNull();
  });

  it("rejects an amount too large to store exactly", () => {
    expect(parseRupeesToPaisa("99999999999999999999")).toBeNull();
  });
});

describe("formatPaisa", () => {
  it.each([
    [0, "0.00"],
    [5, "0.05"],
    [50, "0.50"],
    [500, "5.00"],
    [123450, "1,234.50"],
    [123456700, "1,234,567.00"],
    [-123450, "-1,234.50"],
  ])("%j -> %j", (paisa, text) => {
    expect(formatPaisa(paisa)).toBe(text);
  });
});

describe("paisaToRupeesInput", () => {
  it("has no thousands separators", () => {
    expect(paisaToRupeesInput(123450)).toBe("1234.50");
    expect(paisaToRupeesInput(5)).toBe("0.05");
  });

  it("round-trips through the parser", () => {
    for (const paisa of [0, 1, 99, 100, 1999, 123450, 987654321]) {
      expect(parseRupeesToPaisa(paisaToRupeesInput(paisa))).toBe(paisa);
      expect(parseRupeesToPaisa(formatPaisa(paisa))).toBe(paisa);
    }
  });
});
