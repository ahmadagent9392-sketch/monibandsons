import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getRateLimitSecret } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

// Rate limits on the public forms (014). The count lives in the database
// (check_rate_limit, service role only); this file builds the keys and decides.
// Keys are HMACs, so no raw IP or order number is stored. A limiter that cannot
// answer lets the request through (014 P3): it must never block a real order.

export const RATE_LIMIT_MESSAGE = "Too many tries. Please wait a few minutes and try again.";

export type RateRule = { bucket: string; limit: number; windowSeconds: number };

const MINUTES = 60;
const HOUR = 3600;

/** The limits the owner approved (014 P2). */
export const RATE_RULES = {
  placeOrderIp: { bucket: "place_order:ip", limit: 5, windowSeconds: 10 * MINUTES },
  inquiryIp: { bucket: "inquiry:ip", limit: 3, windowSeconds: 10 * MINUTES },
  trackIp: { bucket: "track:ip", limit: 10, windowSeconds: 10 * MINUTES },
  trackNumber: { bucket: "track:number", limit: 20, windowSeconds: HOUR },
  slipIp: { bucket: "slip:ip", limit: 5, windowSeconds: HOUR },
  slipNumber: { bucket: "slip:number", limit: 10, windowSeconds: HOUR },
} as const satisfies Record<string, RateRule>;

/**
 * The visitor's address. On Vercel the platform sets x-forwarded-for to the real
 * client address, so its first entry is used; x-real-ip is the fallback.
 */
export function clientIp(h: Pick<Headers, "get">): string {
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  return h.get("x-real-ip")?.trim() || "unknown";
}

/** The order number the way the lookup sees it, so "web-2026-000001 " and the real one share a count. */
export function numberKey(number: string): string {
  return number.trim().toUpperCase();
}

export function hashKey(secret: string, value: string): string {
  return createHmac("sha256", secret).update(value).digest("hex");
}

type RpcClient = Pick<SupabaseClient, "rpc">;

/**
 * True when this key is over the rule's limit. Counts the hit when it is not.
 * Any problem (no secret, database error, odd answer) returns false: fail open.
 */
export async function isRateLimited(
  rule: RateRule,
  value: string,
  deps: { secret?: string | null; client?: () => RpcClient } = {},
): Promise<boolean> {
  const secret = deps.secret === undefined ? getRateLimitSecret() : deps.secret;
  if (!secret) return false;
  try {
    const client = (deps.client ?? createAdminClient)();
    const { data, error } = await client.rpc("check_rate_limit", {
      p_bucket: rule.bucket,
      p_key_hash: hashKey(secret, value),
      p_limit: rule.limit,
      p_window_seconds: rule.windowSeconds,
    });
    if (error || typeof data !== "boolean") {
      // Never log the key or the value; the bucket and the database code are enough.
      console.error(`rate limit check failed (${rule.bucket}): ${error?.code ?? "unexpected answer"}`);
      return false;
    }
    return !data;
  } catch {
    console.error(`rate limit check failed (${rule.bucket}): exception`);
    return false;
  }
}

/** Over the limit for the caller's address? Reads the request headers. */
export async function isIpRateLimited(rule: RateRule): Promise<boolean> {
  return isRateLimited(rule, clientIp(await headers()));
}
