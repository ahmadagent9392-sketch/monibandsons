import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/rate-limit")>()),
  isIpRateLimited: vi.fn(),
  isRateLimited: vi.fn(),
}));

import { createAdminClient } from "@/lib/supabase/admin";
import { isIpRateLimited, isRateLimited, RATE_LIMIT_MESSAGE, RATE_RULES } from "@/lib/rate-limit";
import { HONEYPOT_FIELD } from "@/lib/site/inquiry";
import { TRACK_NOT_FOUND } from "@/lib/orders/track";
import { trackOrder } from "./actions";

const RESULT = {
  number: "WEB-2026-000123",
  status: "confirmed",
  fulfilment: "pickup",
  payment_method: "cod",
  payment_proof_status: null,
  created_at: "2026-10-21T10:00:00Z",
  total_paisa: 3000,
  pickup_shop: "Main Shop",
  lines: [{ name: "Cement", unit: "bag", unit_price_paisa: 1500, quantity: 2, line_total_paisa: 3000 }],
  history: [
    { status: "pending", at: "2026-10-21T10:00:00Z" },
    { status: "confirmed", at: "2026-10-21T11:00:00Z" },
  ],
};

function form(fields: Record<string, string> = {}) {
  const data = new FormData();
  data.set("number", "web-2026-000123");
  data.set("phone", "0300-1234567");
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

function fake(answer: { data?: unknown; error?: { code?: string; message?: string } | null } | "throw") {
  const rpc = vi.fn(async () => {
    if (answer === "throw") throw new Error("network");
    return { data: null, error: null, ...answer };
  });
  vi.mocked(createAdminClient).mockReturnValue({ rpc } as never);
  return rpc;
}

describe("trackOrder", () => {
  beforeEach(() => vi.resetAllMocks());

  it("looks the order up with the upper-cased number and the phone as typed, and returns the result", async () => {
    const rpc = fake({ data: RESULT });
    const state = await trackOrder(undefined, form());
    expect(rpc).toHaveBeenCalledWith("track_order", { p_number: "WEB-2026-000123", p_phone: "0300-1234567" });
    expect(state?.result).toEqual(RESULT);
    expect(state?.error).toBeUndefined();
  });

  it("gives the same not-found text for a miss, a trap field, a bad shape and an exception", async () => {
    const miss = { code: "23514", message: "order:track_not_found" };
    expect((await (fake({ error: miss }), trackOrder(undefined, form())))?.error).toBe(TRACK_NOT_FOUND);

    const rpc = fake({ data: RESULT });
    const bot = await trackOrder(undefined, form({ [HONEYPOT_FIELD]: "http://spam" }));
    expect(bot?.error).toBe(TRACK_NOT_FOUND);
    expect(bot?.result).toBeUndefined();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("shows a generic retry text, not the not-found text, for other failures and odd answers", async () => {
    for (const answer of [
      { error: { code: "XX000", message: "relation orders does not exist" } },
      { data: { number: "x" } },
      { data: null },
      "throw" as const,
    ]) {
      fake(answer);
      const state = await trackOrder(undefined, form());
      expect(state?.result).toBeUndefined();
      expect(state?.error).toBe("We could not look up your order. Please try again.");
    }
  });

  it("stops at the visitor limit and at the order-number limit, before the database", async () => {
    const rpc = fake({ data: RESULT });
    vi.mocked(isIpRateLimited).mockResolvedValueOnce(true);
    expect((await trackOrder(undefined, form()))?.error).toBe(RATE_LIMIT_MESSAGE);
    expect(isIpRateLimited).toHaveBeenCalledWith(RATE_RULES.trackIp);

    vi.mocked(isIpRateLimited).mockResolvedValue(false);
    vi.mocked(isRateLimited).mockResolvedValueOnce(true);
    const state = await trackOrder(undefined, form({ number: " web-0000-000000 " }));
    expect(state?.error).toBe(RATE_LIMIT_MESSAGE);
    expect(state?.result).toBeUndefined();
    // Counted by the number as typed (trimmed, upper-cased), whether or not it exists.
    expect(isRateLimited).toHaveBeenCalledWith(RATE_RULES.trackNumber, "WEB-0000-000000");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("counts nothing for a trap field or an empty field", async () => {
    fake({ data: RESULT });
    await trackOrder(undefined, form({ [HONEYPOT_FIELD]: "http://spam" }));
    await trackOrder(undefined, form({ number: "", phone: "" }));
    expect(isIpRateLimited).not.toHaveBeenCalled();
    expect(isRateLimited).not.toHaveBeenCalled();
  });

  it("asks for an empty field without calling the database", async () => {
    const rpc = fake({ data: RESULT });
    const state = await trackOrder(undefined, form({ number: "  ", phone: "" }));
    expect(state?.fieldErrors?.number).toBeDefined();
    expect(state?.fieldErrors?.phone).toBeDefined();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("keeps what was typed so the form can show it again", async () => {
    fake({ error: { code: "23514", message: "order:track_not_found" } });
    const state = await trackOrder(undefined, form());
    expect(state?.values).toEqual({ number: "web-2026-000123", phone: "0300-1234567" });
  });

  it("never logs the phone", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    fake("throw");
    await trackOrder(undefined, form());
    expect(JSON.stringify([...log.mock.calls, ...warn.mock.calls])).not.toContain("1234567");
    log.mockRestore();
    warn.mockRestore();
  });
});
