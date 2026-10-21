import { eachDay, monthStart } from "./period";
import { fillPeriods, type PeriodSales, type SalesRow } from "./sales";

// Figures of the dashboard (UI-01 P3, P4). Pure, no I/O. One sales_summary call
// (grain "day") over `dashboardRanges().from .. today` feeds every card and chart;
// these helpers only cut and add the rows it returns. Money stays integer paisa.

const DAY_MS = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** `date` plus `days` (may be negative), as "YYYY-MM-DD". */
export function addDays(date: string, days: number): string {
  return iso(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS);
}

export type DashboardRanges = {
  /** First day to ask sales_summary for: early enough for every range below. */
  from: string;
  to: string;
  /** The 30-day chart runs from here to `to`, today included. */
  last30From: string;
  /** Month to date: this month's first day to `to`. */
  monthFrom: string;
  /** The same span last month: its first day to `prevMonthTo`, cut at that month's end. */
  prevMonthFrom: string;
  prevMonthTo: string;
};

export function dashboardRanges(today: string): DashboardRanges {
  const monthFrom = monthStart(today);
  const lastMonthEnd = addDays(monthFrom, -1);
  const prevMonthFrom = monthStart(lastMonthEnd);
  const dayOfMonth = Number(today.slice(8, 10));
  const sameDay = addDays(prevMonthFrom, dayOfMonth - 1);
  const last30From = addDays(today, -29);
  return {
    from: prevMonthFrom < last30From ? prevMonthFrom : last30From,
    to: today,
    last30From,
    monthFrom,
    prevMonthFrom,
    prevMonthTo: sameDay < lastMonthEnd ? sameDay : lastMonthEnd,
  };
}

export type SalesTotals = { totalPaisa: number; invoiceCount: number };

/** Sales of the days from `from` to `to` (inclusive), all shops in `rows` added together. */
export function sumRange(rows: readonly SalesRow[], from: string, to: string): SalesTotals {
  let totalPaisa = 0;
  let invoiceCount = 0;
  for (const row of rows) {
    if (row.period < from || row.period > to) continue;
    totalPaisa += row.totalPaisa;
    invoiceCount += row.invoiceCount;
  }
  return { totalPaisa, invoiceCount };
}

/** One line per day from `from` to `to`; a day with no invoices is a zero line. */
export function dailySeries(rows: readonly SalesRow[], from: string, to: string): PeriodSales[] {
  return fillPeriods(eachDay(from, to), rows);
}

/**
 * Average bill = total / invoices, rounded half-up to whole paisa (P4); null with no
 * invoices. Integer maths only: floor((2t + n) / 2n) is round-half-up of t / n.
 */
export function averageBillPaisa(totalPaisa: number, invoiceCount: number): number | null {
  if (invoiceCount <= 0) return null;
  return Math.floor((2 * totalPaisa + invoiceCount) / (2 * invoiceCount));
}

/** Percent change from `previous` to `current`, rounded to a whole percent; null when `previous` is 0 (P4). */
export function percentChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) * 100) / previous);
}

export type Change = { text: string; direction: "up" | "down" | "flat" };

/** "+12% vs last month" for a StatCard, or null when there is nothing to compare with. */
export function changeFor(current: number, previous: number, against: string): Change | null {
  const pct = percentChange(current, previous);
  if (pct === null) return null;
  if (pct === 0) return { text: `0% ${against}`, direction: "flat" };
  return { text: `${pct > 0 ? "+" : ""}${pct}% ${against}`, direction: pct > 0 ? "up" : "down" };
}

/** The day with the most sales, or null when no day sold anything. The earliest wins a tie. */
export function bestDay(series: readonly PeriodSales[]): PeriodSales | null {
  let best: PeriodSales | null = null;
  for (const line of series) if (line.totalPaisa > 0 && (!best || line.totalPaisa > best.totalPaisa)) best = line;
  return best;
}

/** Hour of day (0 to 23) in Pakistan time. */
export function hourInKarachi(now: Date): number {
  const hour = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Karachi", hour: "2-digit", hourCycle: "h23" })
    .formatToParts(now)
    .find((p) => p.type === "hour")?.value;
  return Number(hour ?? 0);
}

export function greeting(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

/** "Test Owner" -> "Test". Empty names stay empty. */
export const firstName = (fullName: string) => fullName.trim().split(/\s+/)[0] ?? "";

/**
 * How full a low-stock line is, 0 to 100, for the little bar: on hand as a share of the
 * minimum. Quantities arrive as decimal strings or numbers. Display only, so plain
 * numbers are fine. Null when there is no usable minimum.
 */
export function stockLevelPercent(onHand: string | number, minQuantity: string | number | null): number | null {
  if (minQuantity === null) return null;
  const min = Number(minQuantity);
  const have = Number(onHand);
  if (!(min > 0) || Number.isNaN(have)) return null;
  return Math.max(0, Math.min(100, Math.round((have / min) * 100)));
}
