import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/notify/order-email", () => ({ sendOrderAlert: vi.fn() }));
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/rate-limit")>()),
  isIpRateLimited: vi.fn(),
  isRateLimited: vi.fn(),
}));
vi.mock("@/lib/site/public-data", () => ({ getPickupShops: vi.fn() }));

import { after } from "next/server";
import { sendOrderAlert } from "@/lib/notify/order-email";
import { HONEYPOT_FIELD } from "@/lib/site/inquiry";
import { getPickupShops } from "@/lib/site/public-data";
import { createAdminClient } from "@/lib/supabase/admin";
import { createPublicClient } from "@/lib/supabase/public";
import { isIpRateLimited, RATE_LIMIT_MESSAGE, RATE_RULES } from "@/lib/rate-limit";
import { placeOrder } from "./actions";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const SHOP = "44444444-4444-4444-8444-444444444444";
const ORDER = "55555555-5555-4555-8555-555555555555";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://ref.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "publishable";

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

const cart = JSON.stringify([
  { productId: A, quantity: 2 },
  { productId: B, quantity: 1 },
]);

const delivery = {
  name: " Ali Khan ",
  phone: "0300 1234567",
  email: "",
  fulfilment: "delivery",
  branchId: "",
  deliveryAddress: "House 1\r\nLahore",
  paymentMethod: "cod",
  note: "",
  cart,
};

type RpcResult = { data?: unknown; error?: { code?: string; message?: string; details?: string | null } | null };

function fakeClient(results: Record<string, RpcResult | Error>) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- typed so tests can read the arguments
  const rpc = vi.fn(async (name: string, _args?: unknown) => {
    const result = results[name];
    if (result instanceof Error) throw result;
    return { data: result?.data ?? null, error: result?.error ?? null };
  });
  // place_order goes through the secret-key client (014 D1); catalog_cart stays public.
  vi.mocked(createAdminClient).mockReturnValue({ rpc } as never);
  vi.mocked(createPublicClient).mockReturnValue({ rpc } as never);
  return rpc;
}

const placed = { data: [{ order_id: ORDER, order_number: "WEB-2026-000029", order_total_paisa: 3750 }] };

describe("placeOrder", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getPickupShops).mockResolvedValue([{ id: SHOP, name: "Main shop", address: "Mall Road" }]);
  });

  it("stops at the visitor limit before place_order, and counts nothing for a trap field", async () => {
    const rpc = fakeClient({ place_order: placed });
    vi.mocked(isIpRateLimited).mockResolvedValueOnce(true);
    const state = await placeOrder(undefined, form(delivery));
    expect(state?.error).toBe(RATE_LIMIT_MESSAGE);
    expect(state?.order).toBeUndefined();
    expect(isIpRateLimited).toHaveBeenCalledWith(RATE_RULES.placeOrderIp);
    expect(rpc).not.toHaveBeenCalled();

    vi.mocked(isIpRateLimited).mockClear();
    await placeOrder(undefined, form({ ...delivery, [HONEYPOT_FIELD]: "http://spam" }));
    expect(isIpRateLimited).not.toHaveBeenCalled();
  });

  it("places a delivery order through place_order with clean values", async () => {
    const rpc = fakeClient({ place_order: placed });
    const state = await placeOrder(undefined, form(delivery));
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("place_order", {
      p_customer: {
        name: "Ali Khan",
        phone: "0300 1234567",
        email: null,
        fulfilment: "delivery",
        branch_id: null,
        delivery_address: "House 1\nLahore",
        payment_method: "cod",
        note: null,
      },
      p_lines: [
        { product_id: A, quantity: 2 },
        { product_id: B, quantity: 1 },
      ],
    });
    expect(state).toEqual({
      order: {
        id: ORDER,
        number: "WEB-2026-000029",
        totalPaisa: 3750,
        phone: "0300 1234567",
        fulfilment: "delivery",
        paymentMethod: "cod",
        shopName: null,
        deliveryAddress: "House 1\nLahore",
      },
    });
  });

  it("places a pickup bank-transfer order and names the shop", async () => {
    const rpc = fakeClient({ place_order: placed });
    const state = await placeOrder(
      undefined,
      form({ ...delivery, fulfilment: "pickup", branchId: SHOP, paymentMethod: "bank_transfer" }),
    );
    expect(rpc.mock.calls[0][1]).toMatchObject({
      p_customer: { fulfilment: "pickup", branch_id: SHOP, delivery_address: null, payment_method: "bank_transfer" },
    });
    expect(state?.order).toMatchObject({ fulfilment: "pickup", paymentMethod: "bank_transfer", shopName: "Main shop" });
  });

  it("still confirms a pickup order when the shop list cannot be read", async () => {
    fakeClient({ place_order: placed });
    vi.mocked(getPickupShops).mockRejectedValue(new Error("down"));
    const state = await placeOrder(undefined, form({ ...delivery, fulfilment: "pickup", branchId: SHOP }));
    expect(state?.order).toMatchObject({ number: "WEB-2026-000029", shopName: null });
  });

  it("looks successful but calls nothing when the trap field is filled", async () => {
    const rpc = fakeClient({ place_order: placed });
    const state = await placeOrder(undefined, form({ ...delivery, [HONEYPOT_FIELD]: "http://spam" }));
    expect(rpc).not.toHaveBeenCalled();
    expect(state?.order?.number).toBe("");
  });

  it.each([
    ["no cart field", { cart: "" }],
    ["an empty cart", { cart: "[]" }],
    ["a cart that is not JSON", { cart: "{x" }],
    ["a cart of bad lines only", { cart: JSON.stringify([{ productId: "x", quantity: 1 }]) }],
  ])("refuses %s and calls nothing", async (_label, over) => {
    const rpc = fakeClient({ place_order: placed });
    const state = await placeOrder(undefined, form({ ...delivery, ...over }));
    expect(rpc).not.toHaveBeenCalled();
    expect(state).toMatchObject({ error: "Your cart is empty.", values: { name: " Ali Khan " } });
  });

  it("returns field errors and the typed values, and calls nothing, for bad input", async () => {
    const rpc = fakeClient({ place_order: placed });
    const state = await placeOrder(
      undefined,
      form({ ...delivery, name: "", phone: "abc", deliveryAddress: " ", paymentMethod: "" }),
    );
    expect(rpc).not.toHaveBeenCalled();
    expect(state?.order).toBeUndefined();
    expect(Object.keys(state?.fieldErrors ?? {}).sort()).toEqual(["deliveryAddress", "name", "paymentMethod", "phone"]);
    expect(state?.values?.phone).toBe("abc");
  });

  it("asks for a shop on pickup without one", async () => {
    const rpc = fakeClient({ place_order: placed });
    const state = await placeOrder(undefined, form({ ...delivery, fulfilment: "pickup", branchId: "" }));
    expect(rpc).not.toHaveBeenCalled();
    expect(state?.fieldErrors?.branchId?.[0]).toBe("Choose the shop you will collect from");
  });

  it("names an out-of-stock product from fresh catalogue data", async () => {
    fakeClient({
      place_order: { error: { code: "23514", message: "order:out_of_stock", details: B } },
      catalog_cart: {
        data: [
          { id: A, slug: "a", name: "Brass tap", unit: "pcs", retail_price_paisa: 100, image_path: null, in_stock: true },
          { id: B, slug: "b", name: "Steel pipe", unit: "m", retail_price_paisa: 50, image_path: null, in_stock: false },
        ],
      },
    });
    const state = await placeOrder(undefined, form(delivery));
    expect(state).toMatchObject({
      error: '"Steel pipe" has just gone out of stock. Please remove it from your cart.',
      productId: B,
    });
    expect(state?.fieldErrors).toBeUndefined();
    expect(state?.order).toBeUndefined();
  });

  it("falls back to 'one of the products' when the names cannot be read", async () => {
    fakeClient({
      place_order: { error: { code: "23514", message: "order:product_unavailable", details: B } },
      catalog_cart: new Error("network"),
    });
    const state = await placeOrder(undefined, form(delivery));
    expect(state?.error).toBe("One of the products is no longer available. Please remove it from your cart.");
  });

  it("puts a field refusal next to its field", async () => {
    fakeClient({ place_order: { error: { code: "23514", message: "order:bad_shop" } }, catalog_cart: { data: [] } });
    const state = await placeOrder(undefined, form({ ...delivery, fulfilment: "pickup", branchId: SHOP }));
    expect(state?.fieldErrors).toEqual({
      branchId: ["That shop is not available for pickup. Please choose another."],
    });
  });

  it.each([
    ["a permission error", { error: { code: "42501", message: "permission denied for function place_order" } }],
    ["a table check", { error: { code: "23514", message: 'violates check constraint "orders_note_length"' } }],
  ])("hides %s behind a general message", async (_label, result) => {
    fakeClient({ place_order: result, catalog_cart: { data: [] } });
    const state = await placeOrder(undefined, form(delivery));
    expect(state?.error).toBe("We could not place your order. Please try again.");
    expect(JSON.stringify(state)).not.toContain("permission denied");
    expect(JSON.stringify(state)).not.toContain("orders_note_length");
  });

  it("gives a general message when the call itself fails", async () => {
    fakeClient({ place_order: new Error("fetch failed") });
    const state = await placeOrder(undefined, form(delivery));
    expect(state?.error).toBe("We could not place your order. Please try again.");
    expect(state?.values?.name).toBe(" Ali Khan ");
  });

  it("warns against ordering twice when the reply has an unexpected shape", async () => {
    fakeClient({ place_order: { data: [] } });
    const state = await placeOrder(undefined, form(delivery));
    expect(state?.order).toBeUndefined();
    expect(state?.error).toContain("Please call us before ordering again");
  });
});

describe("placeOrder new-order email (012)", () => {
  let scheduled: (() => unknown)[];

  beforeEach(() => {
    vi.resetAllMocks();
    scheduled = [];
    vi.mocked(after).mockImplementation((work) => {
      scheduled.push(work as () => unknown);
    });
    vi.mocked(getPickupShops).mockResolvedValue([{ id: SHOP, name: "Main shop", address: "Mall Road" }]);
  });

  it("schedules one email after the order is saved, without sending it in the request", async () => {
    fakeClient({ place_order: placed });
    await placeOrder(undefined, form({ ...delivery, fulfilment: "pickup", branchId: SHOP, paymentMethod: "bank_transfer" }));
    expect(scheduled).toHaveLength(1);
    expect(sendOrderAlert).not.toHaveBeenCalled();

    scheduled[0]();
    expect(sendOrderAlert).toHaveBeenCalledTimes(1);
    const [alert, siteUrl] = vi.mocked(sendOrderAlert).mock.calls[0];
    expect(alert).toMatchObject({
      id: ORDER,
      number: "WEB-2026-000029",
      totalPaisa: 3750,
      customerName: "Ali Khan",
      customerPhone: "0300 1234567",
      fulfilment: "pickup",
      paymentMethod: "bank_transfer",
      shopName: "Main shop",
    });
    expect(Number.isNaN(Date.parse(alert.placedAt))).toBe(false);
    expect(typeof siteUrl).toBe("string");
  });

  it("sends nothing for a bot, an empty cart, bad input or a refused order", async () => {
    const rpc = fakeClient({ place_order: { error: { code: "23514", message: "order:cart_empty" } } });
    await placeOrder(undefined, form({ ...delivery, [HONEYPOT_FIELD]: "http://spam" }));
    await placeOrder(undefined, form({ ...delivery, cart: "[]" }));
    await placeOrder(undefined, form({ ...delivery, name: "" }));
    await placeOrder(undefined, form(delivery));
    expect(rpc.mock.calls.filter(([name]) => name === "place_order")).toHaveLength(1);
    expect(scheduled).toHaveLength(0);
  });

  it("still places the order when the email step is unavailable", async () => {
    fakeClient({ place_order: placed });
    vi.mocked(sendOrderAlert).mockRejectedValue(new Error("smtp down"));
    const state = await placeOrder(undefined, form(delivery));
    expect(state?.order?.number).toBe("WEB-2026-000029");
  });
});
