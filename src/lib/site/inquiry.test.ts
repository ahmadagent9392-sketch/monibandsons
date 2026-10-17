import { describe, expect, it } from "vitest";
import {
  HONEYPOT_FIELD,
  INQUIRY_TOPICS,
  inquirySchema,
  isHoneypotFilled,
  readInquiryValues,
} from "./inquiry";
import { mapBranchRows } from "./public";
import { telLink } from "./links";

const valid = {
  name: "Ali Khan",
  phone: "0300 1234567",
  email: "ali@example.com",
  topic: "general",
  message: "Hello",
};

describe("inquirySchema", () => {
  it("accepts a valid inquiry and trims it", () => {
    const parsed = inquirySchema.parse({
      name: "  Ali  ",
      phone: " +92 300-1234567 ",
      email: " ali@shop.pk ",
      topic: "products",
      message: "  hi \n",
    });
    expect(parsed).toEqual({
      name: "Ali",
      phone: "+92 300-1234567",
      email: "ali@shop.pk",
      topic: "products",
      message: "hi",
    });
  });

  it("turns an empty or blank email into null", () => {
    expect(inquirySchema.parse({ ...valid, email: "" }).email).toBeNull();
    expect(inquirySchema.parse({ ...valid, email: "   " }).email).toBeNull();
  });

  it("accepts every topic", () => {
    for (const { value } of INQUIRY_TOPICS) {
      expect(inquirySchema.parse({ ...valid, topic: value }).topic).toBe(value);
    }
  });

  it("accepts the length limits exactly", () => {
    expect(inquirySchema.safeParse({ ...valid, name: "n".repeat(100) }).success).toBe(true);
    expect(inquirySchema.safeParse({ ...valid, message: "m".repeat(2000) }).success).toBe(true);
    expect(inquirySchema.safeParse({ ...valid, phone: "1234567" }).success).toBe(true);
    expect(inquirySchema.safeParse({ ...valid, phone: "1".repeat(20) }).success).toBe(true);
    expect(inquirySchema.safeParse({ ...valid, email: `${"a".repeat(188)}@example.com` }).success).toBe(true);
  });

  const bad: [string, Partial<Record<keyof typeof valid, unknown>>][] = [
    ["an empty name", { name: "" }],
    ["a blank name", { name: "   " }],
    ["a 101-character name", { name: "n".repeat(101) }],
    ["a phone with letters", { phone: "0300-abcdefg" }],
    ["a 6-digit phone", { phone: "123456" }],
    ["a 21-character phone", { phone: "1".repeat(21) }],
    ["an empty phone", { phone: "" }],
    ["an email without @", { email: "ali.example.com" }],
    ["an email without a dot after @", { email: "a@b" }],
    ["an email with a space", { email: "a b@c.d" }],
    ["a 201-character email", { email: `${"a".repeat(189)}@example.com` }],
    ["an unknown topic", { topic: "billing" }],
    ["a missing topic", { topic: undefined }],
    ["an empty message", { message: "" }],
    ["a message of spaces and a line break", { message: "  \n " }],
    ["a 2001-character message", { message: "m".repeat(2001) }],
  ];

  it.each(bad)("rejects %s", (_label, override) => {
    expect(inquirySchema.safeParse({ ...valid, ...override }).success).toBe(false);
  });

  it("gives a readable message per field", () => {
    const result = inquirySchema.safeParse({ ...valid, name: "", phone: "x" });
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.issues.map((i) => `${String(i.path[0])}:${i.message}`);
      expect(messages).toContain("name:Please enter your name");
      expect(messages.some((m) => m.startsWith("phone:Enter a phone number"))).toBe(true);
    }
  });
});

describe("readInquiryValues and isHoneypotFilled", () => {
  it("reads strings and defaults the topic to general", () => {
    const form = new FormData();
    form.set("name", "Ali");
    form.set("message", "Hi");
    expect(readInquiryValues(form)).toEqual({
      name: "Ali",
      phone: "",
      email: "",
      topic: "general",
      message: "Hi",
    });
  });

  it("turns the browser's CRLF and lone CR line breaks into \\n", () => {
    const form = new FormData();
    form.set("message", "one\r\ntwo\rthree\nfour");
    expect(readInquiryValues(form).message).toBe("one\ntwo\nthree\nfour");
  });

  it("lets a 2000-character message with line breaks through after the browser's CRLF", () => {
    const typed = `${"a".repeat(999)}\n${"b".repeat(1000)}`; // 2000 characters
    const form = new FormData();
    form.set("message", typed.replace(/\n/g, "\r\n")); // 2001 characters as submitted
    expect(readInquiryValues(form).message).toBe(typed);
    expect(inquirySchema.safeParse({ ...valid, message: readInquiryValues(form).message }).success).toBe(true);
  });

  it("ignores a file where text is expected", () => {
    const form = new FormData();
    form.set("name", new File(["x"], "x.txt"));
    expect(readInquiryValues(form).name).toBe("");
  });

  it("flags only a non-blank trap field", () => {
    const form = new FormData();
    expect(isHoneypotFilled(form)).toBe(false);
    form.set(HONEYPOT_FIELD, "   ");
    expect(isHoneypotFilled(form)).toBe(false);
    form.set(HONEYPOT_FIELD, "http://spam.example");
    expect(isHoneypotFilled(form)).toBe(true);
  });
});

describe("mapBranchRows", () => {
  it("maps rows and cleans blank contact fields to null", () => {
    expect(
      mapBranchRows([
        { name: "Main", address: " 1 Road ", phone: " 042 111 " },
        { name: "Second", address: "  ", phone: null },
      ]),
    ).toEqual([
      { name: "Main", address: "1 Road", phone: "042 111" },
      { name: "Second", address: null, phone: null },
    ]);
  });

  it("treats null as no branches", () => {
    expect(mapBranchRows(null)).toEqual([]);
    expect(mapBranchRows([])).toEqual([]);
  });

  it("throws on a wrong shape instead of showing a broken list", () => {
    expect(() => mapBranchRows([{ name: 5 }])).toThrow();
    expect(() => mapBranchRows("nope")).toThrow();
  });
});

describe("telLink", () => {
  it("keeps digits and a leading plus only", () => {
    expect(telLink("042 111-2233")).toBe("tel:0421112233");
    expect(telLink(" +92 300 1234567 ")).toBe("tel:+923001234567");
  });

  it("returns null without digits", () => {
    expect(telLink(null)).toBeNull();
    expect(telLink("")).toBeNull();
    expect(telLink("n/a")).toBeNull();
  });
});
