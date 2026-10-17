import { describe, expect, it } from "vitest";
import {
  imageExtension,
  MAX_IMAGE_BYTES,
  publicImageUrl,
  productImagePath,
  productImageUrl,
  validateImageFile,
} from "./images";

describe("validateImageFile", () => {
  it.each(["image/jpeg", "image/png", "image/webp"])("accepts %s", (type) => {
    expect(validateImageFile({ type, size: 1000 })).toBeNull();
  });

  it("accepts a file of exactly 2 MB and rejects one byte more", () => {
    expect(validateImageFile({ type: "image/png", size: MAX_IMAGE_BYTES })).toBeNull();
    expect(validateImageFile({ type: "image/png", size: MAX_IMAGE_BYTES + 1 })).toMatch(/2 MB/);
  });

  it.each(["image/gif", "image/svg+xml", "application/pdf", "text/plain", ""])(
    "rejects the type %j",
    (type) => {
      expect(validateImageFile({ type, size: 1000 })).toMatch(/JPEG, PNG or WebP/);
    },
  );

  it("rejects an empty file", () => {
    expect(validateImageFile({ type: "image/png", size: 0 })).toMatch(/empty/);
  });
});

describe("productImagePath", () => {
  it("builds <productId>/<uuid>.<ext> from the mime type", () => {
    expect(productImagePath("p1", "image/jpeg", "u1")).toBe("p1/u1.jpg");
    expect(productImagePath("p1", "image/png", "u1")).toBe("p1/u1.png");
    expect(productImagePath("p1", "image/webp", "u1")).toBe("p1/u1.webp");
  });

  it("throws for an unsupported type", () => {
    expect(() => productImagePath("p1", "image/gif", "u1")).toThrow();
  });
});

describe("imageExtension", () => {
  it("maps the three image types and throws for others", () => {
    expect(imageExtension("image/jpeg")).toBe("jpg");
    expect(imageExtension("image/png")).toBe("png");
    expect(imageExtension("image/webp")).toBe("webp");
    expect(() => imageExtension("image/svg+xml")).toThrow();
  });
});

describe("publicImageUrl", () => {
  it("uses the given bucket", () => {
    expect(publicImageUrl("https://abc.supabase.co/", "site-images", "banners/b/u.png")).toBe(
      "https://abc.supabase.co/storage/v1/object/public/site-images/banners/b/u.png",
    );
  });
});

describe("productImageUrl", () => {
  it("points at the public object URL, tolerating a trailing slash", () => {
    const expected = "https://abc.supabase.co/storage/v1/object/public/product-images/p1/u1.png";
    expect(productImageUrl("https://abc.supabase.co", "p1/u1.png")).toBe(expected);
    expect(productImageUrl("https://abc.supabase.co/", "p1/u1.png")).toBe(expected);
  });
});
