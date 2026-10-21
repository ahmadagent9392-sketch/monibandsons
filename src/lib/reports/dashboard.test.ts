import { describe, expect, it } from "vitest";
import {
  addDays,
  averageBillPaisa,
  bestDay,
  changeFor,
  dailySeries,
  dashboardRanges,
  firstName,
  greeting,
  hourInKarachi,
  percentChange,
  stockLevelPercent,
  sumRange,
} from "./dashboard";
import type { SalesRow } from "./sales";

const row = (period: string, totalPaisa: number, invoiceCount = 1, branchId = "b1"): SalesRow => ({
  period,
  branchId,
  invoiceCount,
  subtotalPaisa: totalPaisa,
  discountPaisa: 0,
  totalPaisa,
});

describe("addDays", () => {
  it("crosses month and year ends", () => {
    expect(addDays("2026-10-22", -29)).toBe("2026-09-23");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(addDays("2026-02-27", 2)).toBe("2026-03-01");
  });
});

describe("dashboardRanges", () => {
  it("mid-month: the same span last month starts on the 1st and ends on the same day number", () => {
    const r = dashboardRanges("2026-10-22");
    expect(r).toEqual({
      from: "2026-09-01",
      to: "2026-10-22",
      last30From: "2026-09-23",
      monthFrom: "2026-10-01",
      prevMonthFrom: "2026-09-01",
      prevMonthTo: "2026-09-22",
    });
  });

  it("is cut at the end of a shorter last month", () => {
    const r = dashboardRanges("2026-03-31");
    expect(r.prevMonthFrom).toBe("2026-02-01");
    expect(r.prevMonthTo).toBe("2026-02-28");
  });

  it("the first day of a month compares one day with one day", () => {
    const r = dashboardRanges("2026-10-01");
    expect(r.monthFrom).toBe("2026-10-01");
    expect(r.prevMonthTo).toBe("2026-09-01");
  });

  it("asks for the earlier of last month's start and the 30-day chart's start", () => {
    // Usually last month's first day is earlier ...
    expect(dashboardRanges("2026-10-12").from).toBe("2026-09-01");
    expect(dashboardRanges("2026-12-31").from).toBe("2026-11-01");
    // ... but on 1 March, 30 days back (31 Jan) is earlier than 1 Feb.
    const r = dashboardRanges("2027-03-01");
    expect(r.last30From).toBe("2027-01-31");
    expect(r.prevMonthFrom).toBe("2027-02-01");
    expect(r.from).toBe("2027-01-31");
  });

  it("works across a year end", () => {
    const r = dashboardRanges("2026-01-15");
    expect(r.prevMonthFrom).toBe("2025-12-01");
    expect(r.prevMonthTo).toBe("2025-12-15");
  });
});

describe("sumRange", () => {
  const rows = [row("2026-10-01", 100, 2), row("2026-10-02", 250, 1, "b2"), row("2026-10-02", 50, 1), row("2026-10-03", 999)];

  it("adds every shop's rows inside the range, both ends included", () => {
    expect(sumRange(rows, "2026-10-01", "2026-10-02")).toEqual({ totalPaisa: 400, invoiceCount: 4 });
  });

  it("an empty range is zero", () => {
    expect(sumRange(rows, "2026-11-01", "2026-11-05")).toEqual({ totalPaisa: 0, invoiceCount: 0 });
    expect(sumRange([], "2026-10-01", "2026-10-02")).toEqual({ totalPaisa: 0, invoiceCount: 0 });
  });
});

describe("dailySeries", () => {
  it("has one line per day, zero where nothing sold", () => {
    const series = dailySeries([row("2026-10-02", 500, 2)], "2026-10-01", "2026-10-03");
    expect(series.map((l) => [l.period, l.totalPaisa, l.invoiceCount])).toEqual([
      ["2026-10-01", 0, 0],
      ["2026-10-02", 500, 2],
      ["2026-10-03", 0, 0],
    ]);
  });
});

describe("averageBillPaisa", () => {
  it("no invoices: null", () => {
    expect(averageBillPaisa(0, 0)).toBeNull();
  });

  it("divides and rounds half up to whole paisa", () => {
    expect(averageBillPaisa(1000, 4)).toBe(250);
    expect(averageBillPaisa(1001, 4)).toBe(250); // 250.25
    expect(averageBillPaisa(1002, 4)).toBe(251); // 250.5 rounds up
    expect(averageBillPaisa(1, 3)).toBe(0); // 0.33
    expect(averageBillPaisa(2, 3)).toBe(1); // 0.67
  });

  it("stays exact on large amounts", () => {
    expect(averageBillPaisa(9_007_199_254_740, 3)).toBe(3_002_399_751_580); // 3002399751580.33
  });
});

describe("percentChange", () => {
  it("a zero or missing previous figure cannot be compared", () => {
    expect(percentChange(500, 0)).toBeNull();
  });

  it("rounds to a whole percent, up and down", () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(50, 100)).toBe(-50);
    expect(percentChange(100, 100)).toBe(0);
    expect(percentChange(0, 100)).toBe(-100);
    expect(percentChange(1, 3)).toBe(-67);
  });
});

describe("changeFor", () => {
  it("builds the card text with a sign and a direction", () => {
    expect(changeFor(120, 100, "vs last month")).toEqual({ text: "+20% vs last month", direction: "up" });
    expect(changeFor(80, 100, "vs last month")).toEqual({ text: "-20% vs last month", direction: "down" });
    expect(changeFor(100, 100, "vs last month")).toEqual({ text: "0% vs last month", direction: "flat" });
  });

  it("is null when there is nothing to compare with", () => {
    expect(changeFor(100, 0, "vs last month")).toBeNull();
  });
});

describe("bestDay", () => {
  const line = (period: string, totalPaisa: number) => ({
    period,
    invoiceCount: 1,
    subtotalPaisa: totalPaisa,
    discountPaisa: 0,
    totalPaisa,
  });

  it("is the day with the most sales; the earliest wins a tie", () => {
    expect(bestDay([line("a", 5), line("b", 9), line("c", 9)])?.period).toBe("b");
  });

  it("is null when nothing sold", () => {
    expect(bestDay([line("a", 0), line("b", 0)])).toBeNull();
    expect(bestDay([])).toBeNull();
  });
});

describe("greeting and names", () => {
  it.each([
    [0, "Good morning"],
    [11, "Good morning"],
    [12, "Good afternoon"],
    [16, "Good afternoon"],
    [17, "Good evening"],
    [23, "Good evening"],
  ])("hour %d -> %s", (hour, text) => {
    expect(greeting(hour)).toBe(text);
  });

  it("reads the hour in Pakistan time (UTC+5)", () => {
    expect(hourInKarachi(new Date("2026-10-22T07:30:00Z"))).toBe(12);
    expect(hourInKarachi(new Date("2026-10-22T20:00:00Z"))).toBe(1); // next day 01:00
  });

  it("firstName takes the first word", () => {
    expect(firstName("Test Owner")).toBe("Test");
    expect(firstName("  Ali  ")).toBe("Ali");
    expect(firstName("")).toBe("");
  });
});

describe("stockLevelPercent", () => {
  it("is on hand as a share of the minimum", () => {
    expect(stockLevelPercent("262.000", "267.000")).toBe(98);
    expect(stockLevelPercent(50, 200)).toBe(25);
  });

  it("is kept between 0 and 100", () => {
    expect(stockLevelPercent(-5, 10)).toBe(0);
    expect(stockLevelPercent(30, 10)).toBe(100);
  });

  it("is null without a usable minimum", () => {
    expect(stockLevelPercent(5, null)).toBeNull();
    expect(stockLevelPercent(5, 0)).toBeNull();
    expect(stockLevelPercent("x", 10)).toBeNull();
  });
});
