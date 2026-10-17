import { describe, expect, it } from "vitest";
import {
  categoryActiveSchema,
  categoryInputSchema,
  categoryUpdateSchema,
  productActiveSchema,
  productImageSchema,
  productInputSchema,
  productUpdateSchema,
} from "./schema";

const ID = "6f1f8b6e-6c5c-4d1c-9a4e-2b1f3c4d5e6f";
const valid = {
  name: "  Copper Wire ",
  categoryId: ID,
  description: "",
  unit: " metre ",
  retailPricePaisa: "1,234.50",
};

describe("categoryInputSchema", () => {
  it("trims the name", () => {
    expect(categoryInputSchema.parse({ name: "  Cables " })).toEqual({ name: "Cables" });
  });

  it("rejects an empty or over-long name", () => {
    expect(categoryInputSchema.safeParse({ name: "   " }).success).toBe(false);
    expect(categoryInputSchema.safeParse({ name: "a".repeat(101) }).success).toBe(false);
  });
});

describe("categoryUpdateSchema", () => {
  it("requires a uuid id", () => {
    expect(categoryUpdateSchema.safeParse({ id: "nope", name: "X" }).success).toBe(false);
    expect(categoryUpdateSchema.safeParse({ id: ID, name: "X" }).success).toBe(true);
  });
});

describe("productInputSchema", () => {
  it("turns rupees into paisa, trims text and nulls an empty description", () => {
    expect(productInputSchema.parse(valid)).toEqual({
      name: "Copper Wire",
      categoryId: ID,
      description: null,
      unit: "metre",
      retailPricePaisa: 123450,
    });
  });

  it("keeps a description when given", () => {
    expect(productInputSchema.parse({ ...valid, description: " 2.5mm " }).description).toBe(
      "2.5mm",
    );
  });

  it("accepts a price of zero", () => {
    expect(productInputSchema.parse({ ...valid, retailPricePaisa: "0" }).retailPricePaisa).toBe(0);
  });

  it.each(["", "-5", "1.234", "Rs 5", "abc", "1,2,3"])("rejects the price %j", (price) => {
    const result = productInputSchema.safeParse({ ...valid, retailPricePaisa: price });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path[0] === "retailPricePaisa")).toBe(true);
    }
  });

  it("rejects a missing name, unit or category", () => {
    expect(productInputSchema.safeParse({ ...valid, name: " " }).success).toBe(false);
    expect(productInputSchema.safeParse({ ...valid, unit: "" }).success).toBe(false);
    expect(productInputSchema.safeParse({ ...valid, categoryId: "" }).success).toBe(false);
    expect(productInputSchema.safeParse({ ...valid, categoryId: "not-a-uuid" }).success).toBe(
      false,
    );
  });
});

describe("productUpdateSchema", () => {
  it("requires a uuid id", () => {
    expect(productUpdateSchema.safeParse({ ...valid, id: "nope" }).success).toBe(false);
    expect(productUpdateSchema.safeParse({ ...valid, id: ID }).success).toBe(true);
  });
});

describe("productImageSchema", () => {
  const FILE = "0b6c2f0e-3c8a-4f6e-8d2a-5a1b7c9d4e10";

  it.each(["jpg", "png", "webp"])("accepts a path in the product's own folder (.%s)", (ext) => {
    expect(productImageSchema.safeParse({ id: ID, path: `${ID}/${FILE}.${ext}` }).success).toBe(
      true,
    );
  });

  it("accepts null, which removes the image", () => {
    expect(productImageSchema.safeParse({ id: ID, path: null }).success).toBe(true);
  });

  it.each([
    ["another product's folder", `${FILE}/${FILE}.png`],
    ["path traversal", `${ID}/../${FILE}.png`],
    ["a nested folder", `${ID}/x/${FILE}.png`],
    ["a bad extension", `${ID}/${FILE}.gif`],
    ["a non-uuid name", `${ID}/photo.png`],
    ["an empty string", ""],
  ])("rejects %s", (_label, path) => {
    expect(productImageSchema.safeParse({ id: ID, path }).success).toBe(false);
  });

  it("requires a uuid product id", () => {
    expect(productImageSchema.safeParse({ id: "nope", path: null }).success).toBe(false);
  });
});

describe("active schemas", () => {
  it.each([categoryActiveSchema, productActiveSchema])(
    "turn the form string into a boolean",
    (schema) => {
      expect(schema.parse({ id: ID, active: "false" }).active).toBe(false);
      expect(schema.parse({ id: ID, active: "true" }).active).toBe(true);
      expect(schema.safeParse({ id: ID, active: "maybe" }).success).toBe(false);
    },
  );
});
