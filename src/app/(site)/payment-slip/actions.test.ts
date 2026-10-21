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
import { SLIP_MAX_BYTES } from "@/lib/orders/slip";
import { uploadPaymentSlip } from "./actions";

const ORDER = "11111111-1111-4111-8111-111111111111";
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
const NOT_ACCEPTED = { code: "23514", message: "order:slip_not_accepted" };

function form(fields: Record<string, string> = {}, file: File | null = new File([PNG], "slip.png", { type: "image/png" })) {
  const data = new FormData();
  data.set("number", "web-2026-000123");
  data.set("phone", "0300-1234567");
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  if (file) data.set("file", file);
  return data;
}

type Results = {
  target?: { data?: unknown; error?: { code?: string; message?: string } | null };
  submit?: { data?: unknown; error?: { code?: string; message?: string } | null };
  upload?: { error: { message: string } | null } | "throw";
};

function fakes(results: Results = {}) {
  const rpc = vi.fn(async (name: string) => {
    if (name === "payment_slip_target") return { data: ORDER, error: null, ...results.target };
    if (name === "submit_payment_proof") return { data: "proof-id", error: null, ...results.submit };
    throw new Error(`unexpected rpc ${name}`);
  });
  const upload = vi.fn(async () => {
    if (results.upload === "throw") throw new Error("network");
    return results.upload ?? { error: null };
  });
  const remove = vi.fn(async () => ({ error: null }));
  const from = vi.fn(() => ({ upload, remove }));
  // Both functions and the private bucket go through the secret-key client (014 D1).
  vi.mocked(createAdminClient).mockReturnValue({ rpc, storage: { from } } as never);
  return { rpc, upload, remove, from };
}

describe("uploadPaymentSlip", () => {
  beforeEach(() => vi.resetAllMocks());

  it("stops at the visitor limit and at the order-number limit, before the database and the bucket", async () => {
    const { rpc, upload } = fakes();
    vi.mocked(isIpRateLimited).mockResolvedValueOnce(true);
    expect((await uploadPaymentSlip(undefined, form()))?.error).toBe(RATE_LIMIT_MESSAGE);
    expect(isIpRateLimited).toHaveBeenCalledWith(RATE_RULES.slipIp);

    vi.mocked(isIpRateLimited).mockResolvedValue(false);
    vi.mocked(isRateLimited).mockResolvedValueOnce(true);
    const state = await uploadPaymentSlip(undefined, form({ number: " web-2026-000123 " }));
    expect(state?.error).toBe(RATE_LIMIT_MESSAGE);
    expect(state?.done).toBeUndefined();
    expect(isRateLimited).toHaveBeenCalledWith(RATE_RULES.slipNumber, "WEB-2026-000123");
    expect(rpc).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
  });

  it("counts nothing for a trap field", async () => {
    fakes();
    await uploadPaymentSlip(undefined, form({ [HONEYPOT_FIELD]: "http://spam" }));
    expect(isIpRateLimited).not.toHaveBeenCalled();
    expect(isRateLimited).not.toHaveBeenCalled();
  });

  it("finds the order, stores the file under its folder, records it, and says done", async () => {
    const { rpc, upload, from, remove } = fakes();
    const state = await uploadPaymentSlip(undefined, form());
    expect(state).toEqual({ done: true });

    expect(rpc).toHaveBeenNthCalledWith(1, "payment_slip_target", { p_number: "WEB-2026-000123", p_phone: "0300-1234567" });
    expect(from).toHaveBeenCalledWith("payment-slips");
    const [path, bytes, options] = upload.mock.calls[0] as unknown as [string, Uint8Array, Record<string, unknown>];
    expect(path).toMatch(new RegExp(`^${ORDER}/[0-9a-f-]{36}\\.png$`));
    expect(bytes).toHaveLength(PNG.length);
    expect(options).toMatchObject({ contentType: "image/png", upsert: false });
    expect(rpc).toHaveBeenNthCalledWith(2, "submit_payment_proof", {
      p_number: "WEB-2026-000123",
      p_phone: "0300-1234567",
      p_path: path,
      p_content_type: "image/png",
      p_size: PNG.length,
    });
    expect(remove).not.toHaveBeenCalled();
  });

  it("takes the type from the bytes, not the file name", async () => {
    const { upload } = fakes();
    const pdf = new File([new TextEncoder().encode("%PDF-1.4 ...")], "slip.png", { type: "image/png" });
    await uploadPaymentSlip(undefined, form({}, pdf));
    expect((upload.mock.calls[0] as unknown as unknown[])[0]).toMatch(/\.pdf$/);
    expect((upload.mock.calls[0] as unknown as unknown[][])[2]).toMatchObject({ contentType: "application/pdf" });
  });

  it("looks successful but calls nothing when the trap field is filled", async () => {
    const { rpc, upload } = fakes();
    const state = await uploadPaymentSlip(undefined, form({ [HONEYPOT_FIELD]: "http://spam" }));
    expect(state).toEqual({ done: true });
    expect(rpc).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
  });

  it("returns field errors and the typed values, and calls nothing, for a bad number or phone", async () => {
    const { rpc, upload } = fakes();
    const state = await uploadPaymentSlip(undefined, form({ number: "123", phone: "abc" }));
    expect(state?.fieldErrors?.number).toBeDefined();
    expect(state?.fieldErrors?.phone).toBeDefined();
    expect(state?.values).toEqual({ number: "123", phone: "abc" });
    expect(rpc).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
  });

  it.each([
    ["no file", null, /choose a file/],
    ["an empty file", new File([], "slip.png"), /choose a file/],
    ["a renamed text file", new File(["<html></html>"], "slip.png", { type: "image/png" }), /JPEG, PNG, WebP or PDF/],
    ["a file over 5 MB", new File([PNG, new Uint8Array(SLIP_MAX_BYTES)], "big.png", { type: "image/png" }), /too big/],
  ])("refuses %s before asking the database anything", async (_name, file, message) => {
    const { rpc, upload } = fakes();
    const state = await uploadPaymentSlip(undefined, form({}, file));
    expect(state?.fieldErrors?.file?.[0]).toMatch(message);
    expect(state?.values).toEqual({ number: "web-2026-000123", phone: "0300-1234567" });
    expect(rpc).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
  });

  it("does not store anything when the order may not take a slip, with the same message", async () => {
    const { upload, rpc } = fakes({ target: { data: null, error: NOT_ACCEPTED } });
    const state = await uploadPaymentSlip(undefined, form());
    expect(state?.error).toMatch(/order number and phone number/);
    expect(upload).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("removes the file again when recording it is refused", async () => {
    const { upload, remove } = fakes({ submit: { data: null, error: NOT_ACCEPTED } });
    const state = await uploadPaymentSlip(undefined, form());
    expect(state?.error).toMatch(/order number and phone number/);
    expect(remove).toHaveBeenCalledWith([(upload.mock.calls[0] as unknown as string[])[0]]);
  });

  it("removes the file again when recording it throws", async () => {
    const { rpc, remove } = fakes();
    rpc.mockImplementation(async (name: string) => {
      if (name === "payment_slip_target") return { data: ORDER, error: null };
      throw new Error("network");
    });
    const state = await uploadPaymentSlip(undefined, form());
    expect(state?.error).toBe("We could not save your slip. Please try again.");
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("says so and records nothing when the upload fails", async () => {
    for (const upload of [{ error: { message: "storage down" } }, "throw"] as const) {
      const { rpc } = fakes({ upload });
      const state = await uploadPaymentSlip(undefined, form());
      expect(state?.error).toBe("We could not save your slip. Please try again.");
      expect(rpc).toHaveBeenCalledTimes(1); // only payment_slip_target
    }
  });

  it("never shows database text", async () => {
    fakes({ target: { data: null, error: { code: "XX000", message: "relation orders does not exist" } } });
    const state = await uploadPaymentSlip(undefined, form());
    expect(state?.error).toBe("We could not save your slip. Please try again.");
  });
});
