import { describe, expect, it } from "vitest";
import { DIVISIONS, findDivision, WHATSAPP } from "@/content/site";
import { mapsLink, whatsappLink } from "./links";

describe("whatsappLink", () => {
  it("builds a wa.me link from the digits only", () => {
    expect(whatsappLink("+92 300-1234567")).toBe("https://wa.me/923001234567");
  });

  it("adds the encoded prefilled text", () => {
    expect(whatsappLink("923001234567", "Hello & welcome? 100%")).toBe(
      "https://wa.me/923001234567?text=Hello%20%26%20welcome%3F%20100%25",
    );
  });

  it("leaves the text out when it is blank", () => {
    expect(whatsappLink("923001234567", "   ")).toBe("https://wa.me/923001234567");
    expect(whatsappLink("923001234567", "")).toBe("https://wa.me/923001234567");
  });

  it("returns null when the number has no digits", () => {
    expect(whatsappLink("")).toBeNull();
    expect(whatsappLink("n/a")).toBeNull();
  });

  it("works with the configured number", () => {
    expect(whatsappLink(WHATSAPP.number, WHATSAPP.message)).toMatch(/^https:\/\/wa\.me\/\d+\?text=/);
  });
});

describe("mapsLink", () => {
  it("searches the name and address, encoded", () => {
    expect(mapsLink("1 Test Road, Lahore", "Main Shop")).toBe(
      "https://www.google.com/maps/search/?api=1&query=Main%20Shop%2C%201%20Test%20Road%2C%20Lahore",
    );
  });

  it("works with the address alone", () => {
    expect(mapsLink(" Shop 5 & 6, Mall Road ")).toBe(
      "https://www.google.com/maps/search/?api=1&query=Shop%205%20%26%206%2C%20Mall%20Road",
    );
  });

  it("returns null without an address", () => {
    expect(mapsLink(null, "Main Shop")).toBeNull();
    expect(mapsLink(undefined)).toBeNull();
    expect(mapsLink("   ", "Main Shop")).toBeNull();
  });
});

describe("divisions", () => {
  it("has the three divisions with unique slugs", () => {
    expect(DIVISIONS.map((d) => d.slug)).toEqual(["associates", "solution-hub", "social-media"]);
    expect(new Set(DIVISIONS.map((d) => d.slug)).size).toBe(3);
  });

  it("finds a division by slug and nothing for an unknown one", () => {
    expect(findDivision("solution-hub")?.name).toBe("The Solution Hub");
    expect(findDivision("nope")).toBeUndefined();
    expect(findDivision("")).toBeUndefined();
    expect(findDivision("__proto__")).toBeUndefined();
  });
});
