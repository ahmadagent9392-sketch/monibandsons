import { describe, expect, it } from "vitest";
import { ORDER_STATUSES } from "./order";
import { orderStatusTone, slipStatusTone } from "./status-tone";

describe("orderStatusTone", () => {
  it("gives every order status a real tone", () => {
    for (const { value } of ORDER_STATUSES) expect(orderStatusTone(value)).not.toBe("neutral");
  });

  it.each([
    ["pending", "warning"],
    ["confirmed", "info"],
    ["dispatched", "info"],
    ["completed", "success"],
    ["cancelled", "danger"],
  ] as const)("%s -> %s", (status, tone) => {
    expect(orderStatusTone(status)).toBe(tone);
  });

  it("an unknown value is neutral", () => {
    expect(orderStatusTone("something_new")).toBe("neutral");
  });
});

describe("slipStatusTone", () => {
  it.each([
    ["submitted", "warning"],
    ["approved", "success"],
    ["rejected", "danger"],
  ] as const)("%s -> %s", (status, tone) => {
    expect(slipStatusTone(status)).toBe(tone);
  });
});
