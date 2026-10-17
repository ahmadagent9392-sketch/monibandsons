import { z } from "zod";

/**
 * The branch to show: the one in the URL if it is a real id the user may see,
 * otherwise the first allowed branch. A forged or stale `?branch=` can never
 * select a branch outside `allowedIds` (the database would hide its rows too).
 */
export function resolveBranch(param: unknown, allowedIds: readonly string[]): string | null {
  const parsed = z.uuid().safeParse(param);
  if (parsed.success && allowedIds.includes(parsed.data)) return parsed.data;
  return allowedIds[0] ?? null;
}

/** `?low=1` turns on the low-stock-only filter; anything else is off. */
export function parseLowOnly(param: unknown): boolean {
  return param === "1";
}
