import { describe, expect, it } from "vitest";
import { parseLowOnly, resolveBranch } from "./view";

const a = "11111111-1111-4111-8111-111111111111";
const b = "22222222-2222-4222-8222-222222222222";
const other = "33333333-3333-4333-8333-333333333333";

describe("resolveBranch", () => {
  it("uses the requested branch when the user may see it", () => {
    expect(resolveBranch(b, [a, b])).toBe(b);
  });

  it("falls back to the first allowed branch for a branch they may not see", () => {
    expect(resolveBranch(other, [a, b])).toBe(a);
  });

  it.each([undefined, "", "not-a-uuid", ["x"], 5])("falls back for %j", (param) => {
    expect(resolveBranch(param, [a, b])).toBe(a);
  });

  it("returns null when the user has no branches", () => {
    expect(resolveBranch(a, [])).toBeNull();
  });
});

describe("parseLowOnly", () => {
  it("is on only for 1", () => {
    expect(parseLowOnly("1")).toBe(true);
    expect(parseLowOnly("0")).toBe(false);
    expect(parseLowOnly(undefined)).toBe(false);
    expect(parseLowOnly(["1"])).toBe(false);
  });
});
