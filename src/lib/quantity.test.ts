import { describe, expect, it } from "vitest";
import {
  formatQuantity,
  isNegativeQuantity,
  isZeroQuantity,
  parseQuantity,
} from "./quantity";

describe("parseQuantity", () => {
  it.each([
    ["10", "10"],
    ["10.5", "10.5"],
    ["10.500", "10.5"],
    ["1,250.125", "1250.125"],
    [".5", "0.5"],
    ["007", "7"],
    ["0", "0"],
    ["  3  ", "3"],
    ["123456789.999", "123456789.999"],
  ])("accepts %j as %j", (input, expected) => {
    expect(parseQuantity(input)).toBe(expected);
  });

  it.each([
    "",
    ".",
    "abc",
    "1.2345",
    "1,2,3",
    "1e3",
    "Rs 5",
    "-3",
    "5.",
    "1234567890",
    "1 000",
  ])("rejects %j", (input) => {
    expect(parseQuantity(input)).toBeNull();
  });

  describe("signed", () => {
    it.each([
      ["-3", "-3"],
      ["-0.5", "-0.5"],
      ["- 2", "-2"],
      ["4", "4"],
      ["-0", "0"],
    ])("accepts %j as %j", (input, expected) => {
      expect(parseQuantity(input, { signed: true })).toBe(expected);
    });

    it.each(["--3", "-", "-1.2345", "+3"])("rejects %j", (input) => {
      expect(parseQuantity(input, { signed: true })).toBeNull();
    });
  });
});

describe("isZeroQuantity / isNegativeQuantity", () => {
  it("detects zero", () => {
    expect(isZeroQuantity("0")).toBe(true);
    expect(isZeroQuantity("0.000")).toBe(true);
    expect(isZeroQuantity("0.5")).toBe(false);
    expect(isZeroQuantity("-1")).toBe(false);
  });

  it("detects negatives", () => {
    expect(isNegativeQuantity("-1")).toBe(true);
    expect(isNegativeQuantity("-0")).toBe(false);
    expect(isNegativeQuantity("2")).toBe(false);
  });
});

describe("formatQuantity", () => {
  it.each([
    ["10", "10"],
    ["10.000", "10"],
    ["1250.500", "1,250.5"],
    ["0.125", "0.125"],
    ["-1234.5", "-1,234.5"],
    [1250.5, "1,250.5"],
    [0, "0"],
  ])("formats %j as %j", (input, expected) => {
    expect(formatQuantity(input)).toBe(expected);
  });
});
