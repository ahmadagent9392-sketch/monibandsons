import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: vi.fn() }));

import { clientIp, hashKey, isRateLimited, numberKey, RATE_RULES } from "./rate-limit";

const SECRET = "test-secret-0123456789";
const rule = RATE_RULES.trackIp;

const fakeClient = (answer: { data?: unknown; error?: { code: string } | null }) => {
  const rpc = vi.fn().mockResolvedValue({ data: null, error: null, ...answer });
  return { rpc, client: () => ({ rpc }) as never };
};

afterEach(() => vi.restoreAllMocks());

describe("RATE_RULES (014 P2)", () => {
  it("has the approved limits", () => {
    expect(RATE_RULES).toEqual({
      placeOrderIp: { bucket: "place_order:ip", limit: 5, windowSeconds: 600 },
      inquiryIp: { bucket: "inquiry:ip", limit: 3, windowSeconds: 600 },
      trackIp: { bucket: "track:ip", limit: 10, windowSeconds: 600 },
      trackNumber: { bucket: "track:number", limit: 20, windowSeconds: 3600 },
      slipIp: { bucket: "slip:ip", limit: 5, windowSeconds: 3600 },
      slipNumber: { bucket: "slip:number", limit: 10, windowSeconds: 3600 },
    });
  });
});

describe("clientIp", () => {
  const h = (values: Record<string, string>) => ({ get: (name: string) => values[name] ?? null });

  it("uses the first x-forwarded-for entry, trimmed", () => {
    expect(clientIp(h({ "x-forwarded-for": " 1.2.3.4 , 5.6.7.8" }))).toBe("1.2.3.4");
  });
  it("falls back to x-real-ip, then 'unknown'", () => {
    expect(clientIp(h({ "x-real-ip": "9.9.9.9" }))).toBe("9.9.9.9");
    expect(clientIp(h({ "x-forwarded-for": " ", "x-real-ip": "9.9.9.9" }))).toBe("9.9.9.9");
    expect(clientIp(h({}))).toBe("unknown");
  });
});

describe("keys", () => {
  it("numberKey trims and upper-cases", () => {
    expect(numberKey(" web-2026-000001 ")).toBe("WEB-2026-000001");
  });
  it("hashKey is stable, keyed and never contains the value", () => {
    const a = hashKey(SECRET, "1.2.3.4");
    expect(a).toBe(hashKey(SECRET, "1.2.3.4"));
    expect(a).not.toBe(hashKey("another-secret-0123456", "1.2.3.4"));
    expect(a).not.toBe(hashKey(SECRET, "1.2.3.5"));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toContain("1.2.3.4");
  });
});

describe("isRateLimited", () => {
  it("passes the rule and a hashed key, never the raw value", async () => {
    const { rpc, client } = fakeClient({ data: true });
    expect(await isRateLimited(rule, "1.2.3.4", { secret: SECRET, client })).toBe(false);
    expect(rpc).toHaveBeenCalledWith("check_rate_limit", {
      p_bucket: "track:ip",
      p_key_hash: hashKey(SECRET, "1.2.3.4"),
      p_limit: 10,
      p_window_seconds: 600,
    });
    expect(JSON.stringify(rpc.mock.calls)).not.toContain("1.2.3.4");
  });

  it("is limited when the database says no", async () => {
    const { client } = fakeClient({ data: false });
    expect(await isRateLimited(rule, "1.2.3.4", { secret: SECRET, client })).toBe(true);
  });

  it("limits a non-existing order number exactly like an existing one", async () => {
    const { rpc, client } = fakeClient({ data: false });
    expect(await isRateLimited(RATE_RULES.trackNumber, numberKey("web-0000-000000"), { secret: SECRET, client })).toBe(true);
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_bucket: "track:number", p_limit: 20, p_window_seconds: 3600 });
  });

  it("fails open on a database error, an odd answer, an exception or a missing secret", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await isRateLimited(rule, "secret-value", { secret: SECRET, client: fakeClient({ error: { code: "XX000" } }).client })).toBe(false);
    expect(await isRateLimited(rule, "secret-value", { secret: SECRET, client: fakeClient({ data: "yes" }).client })).toBe(false);
    expect(
      await isRateLimited(rule, "secret-value", {
        secret: SECRET,
        client: () => {
          throw new Error("boom");
        },
      }),
    ).toBe(false);
    const none = fakeClient({ data: false });
    expect(await isRateLimited(rule, "secret-value", { secret: null, client: none.client })).toBe(false);
    expect(none.rpc).not.toHaveBeenCalled();
    // The log lines carry the bucket and the code only: no value, no key.
    const logged = log.mock.calls.flat().join(" ");
    expect(logged).not.toContain("secret-value");
    expect(logged).not.toMatch(/[0-9a-f]{64}/);
  });
});
