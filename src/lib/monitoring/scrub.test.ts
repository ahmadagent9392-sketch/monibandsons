import { describe, expect, it } from "vitest";
import { maskPhones, scrubBreadcrumb, scrubEvent, stripQuery } from "./scrub";

describe("maskPhones", () => {
  it.each([
    ["03001234567", "[phone]"],
    ["0300-1234567", "[phone]"],
    ["0300 1234567", "[phone]"],
    ["+92 300 1234567", "[phone]"],
    ["+923001234567", "[phone]"],
    ["call 0300 1234567 now", "call [phone] now"],
    ["a: 03001234567, b: 03111234567", "a: [phone], b: [phone]"],
  ])("masks %j", (input, output) => {
    expect(maskPhones(input)).toBe(output);
  });

  it.each([
    "WEB-2026-000123",
    "order WEB-2026-000123 failed",
    "Invoice MAIN-2026-000045",
    "12345",
    "total 3750 paisa",
    "version 11.4.0",
  ])("leaves %j alone", (input) => {
    expect(maskPhones(input)).toBe(input);
  });
});

describe("stripQuery", () => {
  it("drops the query string and fragment", () => {
    expect(stripQuery("https://shop.example/admin/orders?q=03001234567&status=pending#top")).toBe(
      "https://shop.example/admin/orders",
    );
    expect(stripQuery("/track?number=WEB-2026-000123")).toBe("/track");
    expect(stripQuery("/admin/orders")).toBe("/admin/orders");
  });
  it("masks a phone in the path itself", () => {
    expect(stripQuery("/x/03001234567")).toBe("/x/[phone]");
  });
});

describe("scrubBreadcrumb", () => {
  it("drops the data and masks the message", () => {
    const crumb = scrubBreadcrumb({ category: "console", message: "phone 03001234567", data: { url: "/a?q=1", body: "x" } });
    expect(crumb).toEqual({ category: "console", message: "phone [phone]" });
  });
  it("keeps a crumb with no message", () => {
    expect(scrubBreadcrumb({ category: "navigation", data: { from: "/a" } })).toEqual({ category: "navigation" });
  });
});

describe("scrubEvent", () => {
  const event = () => ({
    event_id: "abc",
    level: "error",
    message: "lookup failed for 0300-1234567",
    transaction: "/admin/orders?q=03001234567",
    user: { ip_address: "1.2.3.4", email: "a@b.pk", id: "u1" },
    extra: { form: { name: "Ali Khan", phone: "03001234567" } },
    request: {
      method: "POST",
      url: "https://shop.example/track?number=WEB-2026-000123",
      data: { name: "Ali Khan", phone: "03001234567", address: "House 1, Lahore" },
      cookies: { session: "secret" },
      headers: { cookie: "session=secret", "x-forwarded-for": "1.2.3.4" },
      query_string: "number=WEB-2026-000123&phone=03001234567",
    },
    exception: {
      values: [
        {
          type: "Error",
          value: "bad phone +92 300 1234567",
          stacktrace: { frames: [{ filename: "a.js", lineno: 1, vars: { phone: "03001234567" } }] },
        },
      ],
    },
    breadcrumbs: [{ category: "fetch", message: "POST 03001234567", data: { url: "/x?phone=1" } }],
    contexts: {
      runtime: { name: "node" },
      trace: { trace_id: "t" },
      "Server Action": { formData: { phone: "03001234567" } },
    },
  });

  it("removes every place a customer detail can sit", () => {
    const out = scrubEvent(event());
    expect(out.user).toBeUndefined();
    expect(out.extra).toBeUndefined();
    expect(out.request).toEqual({ method: "POST", url: "https://shop.example/track" });
    expect(out.contexts).toEqual({ runtime: { name: "node" }, trace: { trace_id: "t" } });
    expect(out.breadcrumbs).toEqual([{ category: "fetch", message: "POST [phone]" }]);
    expect(out.exception?.values?.[0]).toEqual({
      type: "Error",
      value: "bad phone [phone]",
      stacktrace: { frames: [{ filename: "a.js", lineno: 1 }] },
    });
    expect(out.message).toBe("lookup failed for [phone]");
    expect(out.transaction).toBe("/admin/orders");
  });

  it("leaves no customer detail anywhere in the serialised event", () => {
    const text = JSON.stringify(scrubEvent(event()));
    for (const secret of ["1234567", "Ali Khan", "House 1", "a@b.pk", "1.2.3.4", "session=secret", "secret"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("keeps what is needed to debug: id, level, order number in the path", () => {
    const out = scrubEvent({ ...event(), message: "order WEB-2026-000123 failed" });
    expect(out.event_id).toBe("abc");
    expect(out.level).toBe("error");
    expect(out.message).toBe("order WEB-2026-000123 failed");
  });

  it("does not change the event it was given", () => {
    const original = event();
    scrubEvent(original);
    expect(original).toEqual(event());
  });

  it("copes with an event that has none of the optional parts", () => {
    expect(scrubEvent({ event_id: "x" })).toEqual({ event_id: "x" });
  });
});
