// Date helpers for the reports (005). Dates are plain "YYYY-MM-DD" strings in
// Pakistan time (Asia/Karachi), the same zone that sets the invoice year (004 D2).
// No time zone maths on the client: sales_summary does the day/month cut in SQL.
// Pure, no I/O: unit-tested in period.test.ts.

export const REPORT_TIME_ZONE = "Asia/Karachi";

/** Longest range a report may ask for; sales_summary refuses anything longer. */
export const MAX_RANGE_DAYS = 366 * 5;

const DAY_MS = 86_400_000;
const FIRST_YEAR = 2000;

export type DateRange = { from: string; to: string };

/** Today's date in Pakistan time, as "YYYY-MM-DD". */
export function todayInKarachi(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: REPORT_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** A real calendar date in "YYYY-MM-DD" form, otherwise null ("2026-02-30" is null). */
export function parseDateParam(param: unknown): string | null {
  if (typeof param !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(param)) return null;
  const ms = Date.parse(`${param}T00:00:00Z`);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString().slice(0, 10) === param ? param : null;
}

/** Whole days from `from` to `to`, both valid "YYYY-MM-DD". */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** First day of the month of `date`. */
export function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/**
 * The range of a daily-style report from `?from=` and `?to=`. Missing or junk
 * values, a start after the end, or a range over MAX_RANGE_DAYS fall back to the
 * default: the first of this month up to today.
 */
export function resolveDateRange(fromParam: unknown, toParam: unknown, today: string): DateRange {
  const fallback = { from: monthStart(today), to: today };
  const from = parseDateParam(fromParam);
  const to = parseDateParam(toParam);
  if (!from || !to) return fallback;
  const days = daysBetween(from, to);
  if (days < 0 || days >= MAX_RANGE_DAYS) return fallback;
  return { from, to };
}

/**
 * The year of the monthly report from `?year=`: a 4-digit year from 2000 up to
 * the current one. Anything else is the current year.
 */
export function resolveYear(param: unknown, today: string): number {
  const current = Number(today.slice(0, 4));
  if (typeof param !== "string" || !/^\d{4}$/.test(param)) return current;
  const year = Number(param);
  return year >= FIRST_YEAR && year <= current ? year : current;
}

/** January 1 to December 31 of `year`. */
export function yearRange(year: number): DateRange {
  const y = String(year).padStart(4, "0");
  return { from: `${y}-01-01`, to: `${y}-12-31` };
}

/** The first day of each of the 12 months of `year`, for filling months with no sales. */
export function monthPeriods(year: number): string[] {
  const y = String(year).padStart(4, "0");
  return Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, "0")}-01`);
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "2026-10-17" -> "Sat 17 Oct 2026". Built by hand so it never depends on the locale data. */
export function formatDayLabel(date: string): string {
  const [y = "", m = "1", d = "1"] = date.split("-");
  const weekday = new Date(Date.parse(`${date}T00:00:00Z`)).getUTCDay();
  return `${WEEKDAYS[weekday]} ${Number(d)} ${MONTH_NAMES[Number(m) - 1]} ${y}`;
}

/** "2026-10-01" -> "Oct 2026". */
export function formatMonthLabel(date: string): string {
  const [y = "", m = "1"] = date.split("-");
  return `${MONTH_NAMES[Number(m) - 1]} ${y}`;
}

/** Every day from `from` to `to`, inclusive, for filling days with no sales. */
export function eachDay(from: string, to: string): string[] {
  const days: string[] = [];
  const end = Date.parse(`${to}T00:00:00Z`);
  for (let ms = Date.parse(`${from}T00:00:00Z`); ms <= end; ms += DAY_MS) {
    days.push(new Date(ms).toISOString().slice(0, 10));
  }
  return days;
}
