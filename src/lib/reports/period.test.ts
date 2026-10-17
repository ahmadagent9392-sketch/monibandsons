import { describe, expect, it } from "vitest";
import {
  eachDay,
  formatDayLabel,
  formatMonthLabel,
  MAX_RANGE_DAYS,
  monthPeriods,
  monthStart,
  parseDateParam,
  resolveDateRange,
  resolveYear,
  todayInKarachi,
  yearRange,
} from "./period";

describe("todayInKarachi", () => {
  it("uses the Karachi calendar day, not the UTC day", () => {
    // 19:30 UTC on 31 Dec is 00:30 on 1 Jan in Pakistan (UTC+5).
    expect(todayInKarachi(new Date("2026-12-31T19:30:00Z"))).toBe("2027-01-01");
  });

  it("stays on the same day just before Karachi midnight", () => {
    expect(todayInKarachi(new Date("2026-12-31T18:59:59Z"))).toBe("2026-12-31");
  });

  it("zero-pads month and day", () => {
    expect(todayInKarachi(new Date("2026-03-05T06:00:00Z"))).toBe("2026-03-05");
  });
});

describe("parseDateParam", () => {
  it("accepts a real date", () => {
    expect(parseDateParam("2026-10-17")).toBe("2026-10-17");
    expect(parseDateParam("2028-02-29")).toBe("2028-02-29");
  });

  it.each([
    "2026-02-30",
    "2027-02-29",
    "2026-13-01",
    "2026-00-10",
    "2026-1-5",
    "17-10-2026",
    "2026-10-17T00:00:00Z",
    "",
    " 2026-10-17",
  ])("rejects %j", (value) => {
    expect(parseDateParam(value)).toBeNull();
  });

  it("rejects non-strings", () => {
    expect(parseDateParam(undefined)).toBeNull();
    expect(parseDateParam(null)).toBeNull();
    expect(parseDateParam(20261017)).toBeNull();
    expect(parseDateParam(["2026-10-17"])).toBeNull();
  });
});

describe("monthStart", () => {
  it("returns the first day of the month", () => {
    expect(monthStart("2026-10-17")).toBe("2026-10-01");
  });
});

describe("resolveDateRange", () => {
  const today = "2026-10-17";
  const fallback = { from: "2026-10-01", to: "2026-10-17" };

  it("defaults to month to date", () => {
    expect(resolveDateRange(undefined, undefined, today)).toEqual(fallback);
  });

  it("uses a valid range", () => {
    expect(resolveDateRange("2026-09-01", "2026-09-30", today)).toEqual({
      from: "2026-09-01",
      to: "2026-09-30",
    });
  });

  it("accepts a single day", () => {
    expect(resolveDateRange("2026-10-05", "2026-10-05", today)).toEqual({
      from: "2026-10-05",
      to: "2026-10-05",
    });
  });

  it("falls back when one side is missing or junk", () => {
    expect(resolveDateRange("2026-09-01", undefined, today)).toEqual(fallback);
    expect(resolveDateRange("nope", "2026-09-30", today)).toEqual(fallback);
    expect(resolveDateRange("2026-02-30", "2026-03-01", today)).toEqual(fallback);
  });

  it("falls back when the start is after the end", () => {
    expect(resolveDateRange("2026-10-10", "2026-10-01", today)).toEqual(fallback);
  });

  it("falls back for a range of MAX_RANGE_DAYS days or more", () => {
    expect(resolveDateRange("2020-01-01", "2026-10-17", today)).toEqual(fallback);
    expect(MAX_RANGE_DAYS).toBe(1830);
  });

  it("accepts a range just under the limit", () => {
    expect(resolveDateRange("2022-01-01", "2026-10-17", today)).toEqual({
      from: "2022-01-01",
      to: "2026-10-17",
    });
  });
});

describe("resolveYear", () => {
  const today = "2026-10-17";

  it("defaults to the current year", () => {
    expect(resolveYear(undefined, today)).toBe(2026);
  });

  it("uses a valid past or current year", () => {
    expect(resolveYear("2025", today)).toBe(2025);
    expect(resolveYear("2026", today)).toBe(2026);
    expect(resolveYear("2000", today)).toBe(2000);
  });

  it.each(["2027", "1999", "26", "20260", "abc", "", "2025.5", "-2025"])(
    "falls back to the current year for %j",
    (value) => {
      expect(resolveYear(value, today)).toBe(2026);
    },
  );

  it("falls back for non-strings", () => {
    expect(resolveYear(2025, today)).toBe(2026);
    expect(resolveYear(["2025"], today)).toBe(2026);
  });
});

describe("yearRange", () => {
  it("spans January 1 to December 31", () => {
    expect(yearRange(2026)).toEqual({ from: "2026-01-01", to: "2026-12-31" });
  });
});

describe("monthPeriods", () => {
  it("lists the first day of all 12 months", () => {
    const months = monthPeriods(2026);
    expect(months).toHaveLength(12);
    expect(months[0]).toBe("2026-01-01");
    expect(months[8]).toBe("2026-09-01");
    expect(months[11]).toBe("2026-12-01");
  });
});

describe("labels", () => {
  it("formats a day with its weekday", () => {
    expect(formatDayLabel("2026-10-17")).toBe("Sat 17 Oct 2026");
    expect(formatDayLabel("2028-02-29")).toBe("Tue 29 Feb 2028");
    expect(formatDayLabel("2026-01-01")).toBe("Thu 1 Jan 2026");
  });

  it("formats a month", () => {
    expect(formatMonthLabel("2026-10-01")).toBe("Oct 2026");
    expect(formatMonthLabel("2026-01-01")).toBe("Jan 2026");
  });
});

describe("eachDay", () => {
  it("lists every day inclusive", () => {
    expect(eachDay("2026-10-30", "2026-11-02")).toEqual([
      "2026-10-30",
      "2026-10-31",
      "2026-11-01",
      "2026-11-02",
    ]);
  });

  it("handles a leap day and a single day", () => {
    expect(eachDay("2028-02-28", "2028-03-01")).toEqual(["2028-02-28", "2028-02-29", "2028-03-01"]);
    expect(eachDay("2026-10-17", "2026-10-17")).toEqual(["2026-10-17"]);
  });

  it("is empty when from is after to", () => {
    expect(eachDay("2026-10-17", "2026-10-16")).toEqual([]);
  });
});
