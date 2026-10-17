import { describe, expect, it } from "vitest";
import { branchActiveSchema, branchInputSchema, branchUpdateSchema } from "./schema";

describe("branchInputSchema", () => {
  it("accepts a minimal branch and nulls empty optional fields", () => {
    const result = branchInputSchema.parse({
      name: "  Main Shop ",
      kind: "shop",
      address: "",
      phone: "   ",
    });
    expect(result).toEqual({ name: "Main Shop", kind: "shop", address: null, phone: null });
  });

  it("keeps address and phone when given", () => {
    const result = branchInputSchema.parse({
      name: "Godown",
      kind: "godown",
      address: " Block 4 ",
      phone: "0300-1234567",
    });
    expect(result.address).toBe("Block 4");
    expect(result.phone).toBe("0300-1234567");
  });

  it("rejects an empty name", () => {
    expect(branchInputSchema.safeParse({ name: "   ", kind: "shop" }).success).toBe(false);
  });

  it("rejects an unknown kind", () => {
    expect(branchInputSchema.safeParse({ name: "X", kind: "warehouse" }).success).toBe(false);
  });

  it("rejects an over-long name", () => {
    expect(
      branchInputSchema.safeParse({ name: "a".repeat(101), kind: "shop" }).success,
    ).toBe(false);
  });
});

describe("branchUpdateSchema", () => {
  it("requires a uuid id", () => {
    expect(branchUpdateSchema.safeParse({ id: "nope", name: "X", kind: "shop" }).success).toBe(
      false,
    );
    expect(
      branchUpdateSchema.safeParse({
        id: "6f1f8b6e-6c5c-4d1c-9a4e-2b1f3c4d5e6f",
        name: "X",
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
