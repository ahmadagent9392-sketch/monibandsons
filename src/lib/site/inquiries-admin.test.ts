import { describe, expect, it } from "vitest";
import {
  formatReceived,
  inquiryHandledSchema,
  inquirySearch,
  mapInquiryRows,
  pageRange,
  parseInquiryParams,
  topicLabel,
  totalInquiryPages,
} from "./inquiries-admin";

describe("parseInquiryParams", () => {
  it("defaults to the first page of new inquiries", () => {
    expect(parseInquiryParams({})).toEqual({ show: "new", page: 1 });
  });

  it("accepts handled and all", () => {
    expect(parseInquiryParams({ show: "handled" }).show).toBe("handled");
    expect(parseInquiryParams({ show: "all" }).show).toBe("all");
  });

  it("falls back for junk, repeated and odd values", () => {
    expect(parseInquiryParams({ show: "everything" }).show).toBe("new");
    expect(parseInquiryParams({ show: ["all", "handled"] }).show).toBe("all");
    expect(parseInquiryParams({ page: "abc" }).page).toBe(1);
    expect(parseInquiryParams({ page: "-3" }).page).toBe(1);
    expect(parseInquiryParams({ page: "0" }).page).toBe(1);
    expect(parseInquiryParams({ page: "2.5" }).page).toBe(1);
    expect(parseInquiryParams({ page: "" }).page).toBe(1);
    expect(parseInquiryParams({ page: "99999999" }).page).toBe(1);
  });

  it("keeps a good page and caps a huge one", () => {
    expect(parseInquiryParams({ page: "3" }).page).toBe(3);
    expect(parseInquiryParams({ page: "5000" }).page).toBe(2000);
  });
});

describe("paging maths", () => {
  it("gives inclusive 50-row ranges", () => {
    expect(pageRange(1)).toEqual({ from: 0, to: 49 });
    expect(pageRange(3)).toEqual({ from: 100, to: 149 });
  });

  it("counts pages and never returns fewer than one", () => {
    expect(totalInquiryPages(0)).toBe(1);
    expect(totalInquiryPages(50)).toBe(1);
    expect(totalInquiryPages(51)).toBe(2);
  });

  it("builds a query string without the defaults", () => {
    expect(inquirySearch({ show: "new", page: 1 })).toBe("");
    expect(inquirySearch({ show: "all", page: 1 })).toBe("?show=all");
    expect(inquirySearch({ show: "new", page: 2 })).toBe("?page=2");
    expect(inquirySearch({ show: "handled", page: 3 })).toBe("?show=handled&page=3");
  });
});

describe("display helpers", () => {
  it("shows topic labels and passes an unknown topic through", () => {
    expect(topicLabel("solution_hub")).toBe("The Solution Hub");
    expect(topicLabel("mystery")).toBe("mystery");
  });

  it("formats the time in Pakistan time", () => {
    // 15:15 UTC is 20:15 in Pakistan (UTC+5, no daylight saving).
    expect(formatReceived("2026-10-17T15:15:00Z")).toMatch(/17 Oct 2026, 08:15 pm/i);
    // Just before midnight UTC is already the next day in Pakistan.
    expect(formatReceived("2026-12-31T20:00:00Z")).toMatch(/1 Jan 2027, 01:00 am/i);
  });
});

describe("mapInquiryRows", () => {
  const row = {
    id: "6f1f8b6e-6c5c-4d1c-9a4e-2b1f3c4d5e6f",
    name: "Ali",
    phone: "0300 1234567",
    email: null,
    topic: "general",
    message: "Hi",
    created_at: "2026-10-17T15:15:00Z",
    handled_at: null,
  };

  it("maps rows to camelCase", () => {
    expect(mapInquiryRows([row])[0]).toEqual({
      id: row.id,
      name: "Ali",
      phone: "0300 1234567",
      email: null,
      topic: "general",
      message: "Hi",
      createdAt: row.created_at,
      handledAt: null,
    });
  });

  it("treats null as an empty list and throws on a wrong shape", () => {
    expect(mapInquiryRows(null)).toEqual([]);
    expect(() => mapInquiryRows([{ ...row, created_at: 5 }])).toThrow();
    expect(() => mapInquiryRows("nope")).toThrow();
  });
});

describe("inquiryHandledSchema", () => {
  const id = "6f1f8b6e-6c5c-4d1c-9a4e-2b1f3c4d5e6f";

  it("accepts true and false", () => {
    expect(inquiryHandledSchema.parse({ id, handled: "true" }).handled).toBe(true);
    expect(inquiryHandledSchema.parse({ id, handled: "false" }).handled).toBe(false);
  });

  it("rejects a bad id or flag", () => {
    expect(inquiryHandledSchema.safeParse({ id: "x", handled: "true" }).success).toBe(false);
    expect(inquiryHandledSchema.safeParse({ id, handled: "yes" }).success).toBe(false);
    expect(inquiryHandledSchema.safeParse({ id }).success).toBe(false);
  });
});
