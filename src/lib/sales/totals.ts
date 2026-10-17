// Invoice maths for the POS cart preview (004 D5). Money is integer paisa and
// quantities are canonical decimal strings with at most 3 decimals, so
// everything here is exact integer arithmetic (BigInt), never floats.
//
// The database (create_invoice) is authoritative: it recomputes every figure
// from its own prices. This file must give the same answers so the cashier sees
// what will be written; sales/totals.test.ts pins the shared rounding cases.

const QUANTITY = /^(\d+)(?:\.(\d{1,3}))?$/;

// BigInt() calls, not `1000n` literals: tsconfig targets below ES2020.
const THOUSAND = BigInt(1000);
const HALF = BigInt(500);

/** "1.5" -> 1500 (thousandths), or null if it is not a plain non-negative decimal. */
function toMilli(quantity: string): bigint | null {
  const match = QUANTITY.exec(quantity);
  if (!match) return null;
  const [, whole = "0", fraction = ""] = match;
  return BigInt(whole) * THOUSAND + BigInt(fraction.padEnd(3, "0"));
}

/**
 * quantity x unit price, rounded half-up to 1 paisa. Same as `round(q * p)` on
 * a Postgres numeric. Returns null for a quantity that is not a plain decimal
 * string, a price that is not a non-negative safe integer, or a result that is
 * not a safe integer.
 */
export function lineTotalPaisa(quantity: string, unitPricePaisa: number): number | null {
  const milli = toMilli(quantity);
  if (milli === null) return null;
  if (!Number.isSafeInteger(unitPricePaisa) || unitPricePaisa < 0) return null;

  // Both factors are non-negative, so adding half (500 thousandths) before
  // dividing is exactly "round half up".
  const total = (milli * BigInt(unitPricePaisa) + HALF) / THOUSAND;
  return total <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(total) : null;
}

export type CartLine = { quantity: string; unitPricePaisa: number };

export type CartTotals = {
  /** One rounded total per input line, same order. */
  lineTotals: number[];
  subtotalPaisa: number;
  discountPaisa: number;
  /** subtotal - discount. Negative only when `discountTooLarge`. */
  totalPaisa: number;
  /** The database rejects a discount above the subtotal. */
  discountTooLarge: boolean;
  /** The database rejects cash below the total. False while no cash is entered. */
  cashShort: boolean;
  /** cash - total, only when the sale is payable; otherwise null. */
  changePaisa: number | null;
};

/**
 * Totals for a cart. Returns null when any line cannot be priced (bad quantity
 * or price) or a sum leaves the safe-integer range, so the UI shows no total
 * rather than a wrong one.
 */
export function computeTotals(
  lines: readonly CartLine[],
  discountPaisa: number,
  cashReceivedPaisa: number | null,
): CartTotals | null {
  if (!Number.isSafeInteger(discountPaisa) || discountPaisa < 0) return null;
  if (
    cashReceivedPaisa !== null &&
    (!Number.isSafeInteger(cashReceivedPaisa) || cashReceivedPaisa < 0)
  ) {
    return null;
  }

  const lineTotals: number[] = [];
  let subtotal = 0;
  for (const line of lines) {
    const total = lineTotalPaisa(line.quantity, line.unitPricePaisa);
    if (total === null) return null;
    lineTotals.push(total);
    subtotal += total;
    if (!Number.isSafeInteger(subtotal)) return null;
  }

  const totalPaisa = subtotal - discountPaisa;
  const discountTooLarge = discountPaisa > subtotal;
  const cashShort = cashReceivedPaisa !== null && cashReceivedPaisa < totalPaisa;
  const changePaisa =
    cashReceivedPaisa !== null && !discountTooLarge && !cashShort
      ? cashReceivedPaisa - totalPaisa
      : null;

  return {
    lineTotals,
    subtotalPaisa: subtotal,
    discountPaisa,
    totalPaisa,
    discountTooLarge,
    cashShort,
    changePaisa,
  };
}
