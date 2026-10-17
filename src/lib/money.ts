// Money is integer paisa (1/100 PKR) everywhere. Never use floats for money:
// these helpers work on the digits of the string, not on Number arithmetic.

// "1234", "1234.5", "1,234.50", ".5" are fine; "1,2,3", "-5", "1.234", "Rs 5" are not.
const RUPEES = /^(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d{1,2})?$/;

/** Parse what a person types in a price box ("1,234.50") into paisa (123450), or null if invalid. */
export function parseRupeesToPaisa(input: string): number | null {
  const text = input.trim();
  if (text === "" || text === "." || !RUPEES.test(text)) return null;

  const [whole = "", fraction = ""] = text.replaceAll(",", "").split(".");
  const paisa = Number(whole || "0") * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(paisa) ? paisa : null;
}

/** 123450 -> "1,234.50" */
export function formatPaisa(paisa: number): string {
  const negative = paisa < 0;
  const value = Math.abs(paisa);
  // `%` is exact on integers, and subtracting it leaves an exact multiple of 100,
  // so the division is exact too (no float rounding for any safe integer).
  const rest = value % 100;
  const whole = ((value - rest) / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const fraction = rest.toString().padStart(2, "0");
  return `${negative ? "-" : ""}${whole}.${fraction}`;
}

/** 123450 -> "1234.50": the value to pre-fill an edit form with (no thousands separators). */
export function paisaToRupeesInput(paisa: number): string {
  return formatPaisa(paisa).replaceAll(",", "");
}
