import { describe, expect, it } from "vitest";
import { branchActiveSchema, branchInputSchema, branchUpdateSchema } from "./schema";

describe("branchInputSchema", () => {
  it("accepts a minimal branch and nulls empty optional fields", () => {
    const result = branchInputSchema.parse({
      name: "  Main Shop ",
      code: "main",
      kind: "shop",
      address: "",
      phone: "   ",
    });
    expect(result).toEqual({
      name: "Main Shop",
      code: "MAIN",
      kind: "shop",
      address: null,
      phone: null,
    });
  });

  it("keeps address and phone when given", () => {
    const result = branchInputSchema.parse({
      name: "Godown",
      code: "GD1",
      kind: "godown",
      address: " Block 4 ",
      phone: "0300-1234567",
    });
    expect(result.address).toBe("Block 4");
    expect(result.phone).toBe("0300-1234567");
  });

  it("rejects a phone that is not a phone number (QA-01)", () => {
    for (const phone of ["abc", "123", "call me"]) {
      expect(branchInputSchema.safeParse({ name: "X", code: "AB", kind: "shop", phone }).success, phone).toBe(false);
    }
  });

  it("rejects an empty name", () => {
    expect(
      branchInputSchema.safeParse({ name: "   ", code: "AB", kind: "shop" }).success,
    ).toBe(false);
  });

  it("rejects an unknown kind", () => {
    expect(
      branchInputSchema.safeParse({ name: "X", code: "AB", kind: "warehouse" }).success,
    ).toBe(false);
  });

  it("rejects an over-long name", () => {
    expect(
      branchInputSchema.safeParse({ name: "a".repeat(101), code: "AB", kind: "shop" }).success,
    ).toBe(false);
  });

  describe("code", () => {
    const parse = (code: string) =>
      branchInputSchema.safeParse({ name: "X", code, kind: "shop" });

    it("is trimmed and upper-cased", () => {
      expect(parse("  shop1 ").data?.code).toBe("SHOP1");
    });

    it("accepts 2 to 8 letters or digits", () => {
      expect(parse("AB").success).toBe(true);
      expect(parse("ABCD1234").success).toBe(true);
    });

    it("rejects too short, too long, spaces, dashes and symbols", () => {
      expect(parse("A").success).toBe(false);
      expect(parse("ABCDEFGHI").success).toBe(false);
      expect(parse("AB CD").success).toBe(false);
      expect(parse("AB-CD").success).toBe(false);
      expect(parse("AB_1").success).toBe(false);
    });

    it("is required", () => {
      expect(parse("").success).toBe(false);
      expect(branchInputSchema.safeParse({ name: "X", kind: "shop" }).success).toBe(false);
    });
  });
});

describe("branchUpdateSchema", () => {
  it("requires a uuid id", () => {
    expect(
      branchUpdateSchema.safeParse({ id: "nope", name: "X", code: "AB", kind: "shop" }).success,
    ).toBe(false);
    expect(
      branchUpdateSchema.safeParse({
        id: "6f1f8b6e-6c5c-4d1c-9a4e-2b1f3c4d5e6f",
        name: "X",
        code: "AB",
        kind: "shop",
      }).success,
    ).toBe(true);
  });
});

describe("branchActiveSchema", () => {
  it("turns the form string into a boolean", () => {
    const id = "6f1f8b6e-6c5c-4d1c-9a4e-2b1f3c4d5e6f";
    expect(branchActiveSchema.parse({ id, active: "false" }).active).toBe(false);
    expect(branchActiveSchema.parse({ id, active: "true" }).active).toBe(true);
    expect(branchActiveSchema.safeParse({ id, active: "maybe" }).success).toBe(false);
  });
});
