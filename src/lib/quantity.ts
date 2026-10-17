// Stock quantities have up to 3 decimals (numeric(12,3), 003 D1). Like money,
// they stay strings end to end: these helpers work on the digits, never on
// Number arithmetic, so there is no float rounding.

const MAX_INTEGER_DIGITS = 9; // numeric(12,3) = 9 digits before the point

// "10", "1,250.5", ".5" are fine; "1,2,3", "1.2345", "1e3", "Rs 5" are not.
const QUANTITY = /^(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d{1,3})?$/;

/**
 * Parse what a person types into a canonical decimal string ("1,250.50" ->
 * "1250.5", "007" -> "7", "-3" -> "-3" when `signed`), or null if invalid.
 * Zero is valid here ("0"); callers decide whether zero is allowed.
 */
export function parseQuantity(input: string, options: { signed?: boolean } = {}): string | null {
  let text = input.trim();
  let negative = false;
  if (options.signed && text.startsWith("-")) {
    negative = true;
    text = text.slice(1).trim();
  }
  if (text === "" || text === "." || !QUANTITY.test(text)) return null;

  const [wholeRaw = "", fractionRaw = ""] = text.replaceAll(",", "").split(".");
  const whole = wholeRaw.replace(/^0+(?=\d)/, "") || "0";
  const fraction = fractionRaw.replace(/0+$/, "");
  if (whole.length > MAX_INTEGER_DIGITS) return null;

  const value = fraction ? `${whole}.${fraction}` : whole;
  return negative && value !== "0" ? `-${value}` : value;
}

/** True when a canonical quantity string is exactly zero. */
export function isZeroQuantity(value: string): boolean {
  return /^-?0(?:\.0*)?$/.test(value);
}

/** True when a canonical quantity string is below zero. */
export function isNegativeQuantity(value: string): boolean {
  return value.startsWith("-") && !isZeroQuantity(value);
}

/** 1250.5 or "1250.500" -> "1,250.5" (no trailing zeros). */
export function formatQuantity(value: string | number): string {
  const text = typeof value === "number" ? String(value) : value;
  const negative = text.startsWith("-");
  const [whole = "0", fraction = ""] = text.replace("-", "").split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const trimmed = fraction.replace(/0+$/, "");
  return `${negative ? "-" : ""}${grouped}${trimmed ? `.${trimmed}` : ""}`;
}
