import { beforeEach, describe, expect, it, vi } from "vitest";

// The REAL requireRole() runs here; only its inputs (session, DB, Next
// navigation and cache) are faked. So these tests prove a cashier or a person
// with no staff profile is rejected BEFORE the function is called.
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { changeOrderStatus, reviewPaymentSlip } from "./actions";

const ORDER = "6f1f8b6e-6c5c-4d1c-9a4e-2b1f3c4d5e6f";
const SHOP = "44444444-4444-4444-8444-444444444444";
const PRODUCT = "11111111-1111-4111-8111-111111111111";

type RpcError = { code: string; message: string; details?: string | null };

/** Fake session client: signed in as `role` (null = signed in without a staff profile; "anon" = signed out). */
function fakeSupabase(role: string | null, rpcError: RpcError | null = null) {
  const rpcCalls: { fn: string; args: unknown }[] = [];
  const profile = role && role !== "anon" ? { user_id: "u1", full_name: "Tester", role } : null;
  const client = {
    auth: {
      getUser: async () =>
        role === "anon"
          ? { data: { user: null }, error: { message: "no session" } }
          : { data: { user: { id: "u1", email: "t@example.com" } }, error: null },
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: table === "staff_profiles" ? profile : null, error: null }),
          // staff_branches: .eq(user) is awaited directly; order_items: .eq(order).eq(product)
          then: (resolve: (result: unknown) => void) => resolve({ data: [], error: null }),
          eq: async () => ({ data: [{ product_id: PRODUCT, product_name: "Steel pipe" }], error: null }),
        }),
      }),
    }),
    rpc: async (fn: string, args: unknown) => {
      rpcCalls.push({ fn, args });
      return { data: null, error: rpcError };
    },
  };
  vi.mocked(createClient).mockResolvedValue(client as never);
  return { rpcCalls };
}

function form(values: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

const valid = { orderId: ORDER, to: "confirmed", reason: "", branchId: "" };

beforeEach(() => vi.clearAllMocks());

describe("changeOrderStatus: who may call it", () => {
  it("rejects a cashier before any database call", async () => {
    const { rpcCalls } = fakeSupabase("cashier");
    await expect(changeOrderStatus(undefined, form(valid))).rejects.toThrow("REDIRECT:/admin/not-allowed");
    expect(rpcCalls).toEqual([]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("sends a signed-out visitor to the login page", async () => {
    const { rpcCalls } = fakeSupabase("anon");
    await expect(changeOrderStatus(undefined, form(valid))).rejects.toThrow("REDIRECT:/admin/login");
    expect(rpcCalls).toEqual([]);
  });

  it("sends a user with no staff profile to the login page", async () => {
    const { rpcCalls } = fakeSupabase(null);
    await expect(changeOrderStatus(undefined, form(valid))).rejects.toThrow("REDIRECT:/admin/login?reason=no-access");
    expect(rpcCalls).toEqual([]);
  });
});

describe.each(["owner", "branch_manager", "online_staff"])("changeOrderStatus as %s", (role) => {
  it("calls change_order_status with the cleaned values and refreshes both pages", async () => {
    const { rpcCalls } = fakeSupabase(role);
    const result = await changeOrderStatus(
      undefined,
      form({ ...valid, to: "cancelled", reason: "  no answer ", branchId: SHOP.toUpperCase() }),
    );
    expect(result).toEqual({ done: "cancelled" });
    expect(rpcCalls).toEqual([
      {
        fn: "change_order_status",
        args: { p_order_id: ORDER, p_to: "cancelled", p_reason: "no answer", p_branch_id: SHOP },
      },
    ]);
    expect(revalidatePath).toHaveBeenCalledWith(`/admin/orders/${ORDER}`);
    expect(revalidatePath).toHaveBeenCalledWith("/admin/orders");
  });

  it("sends empty reason and branch as null", async () => {
    const { rpcCalls } = fakeSupabase(role);
    await changeOrderStatus(undefined, form(valid));
    expect(rpcCalls[0].args).toEqual({ p_order_id: ORDER, p_to: "confirmed", p_reason: null, p_branch_id: null });
  });
});

describe("changeOrderStatus: bad input never reaches the database", () => {
  it.each([
    ["a bad order id", { orderId: "nope" }],
    ["pending as a target", { to: "pending" }],
    ["an unknown status", { to: "lost" }],
    ["a bad branch id", { branchId: "main" }],
    ["a reason over 500 characters", { reason: "x".repeat(501) }],
  ])("refuses %s", async (_label, change) => {
    const { rpcCalls } = fakeSupabase("owner");
    const result = await changeOrderStatus(undefined, form({ ...valid, ...change }));
    expect(result?.error).toBeTruthy();
    expect(result?.done).toBeUndefined();
    expect(rpcCalls).toEqual([]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("points a long reason and a bad branch at their fields", async () => {
    fakeSupabase("owner");
    expect((await changeOrderStatus(undefined, form({ ...valid, reason: "x".repeat(501) })))?.field).toBe("reason");
    expect((await changeOrderStatus(undefined, form({ ...valid, branchId: "main" })))?.field).toBe("branchId");
  });
});

describe("changeOrderStatus: database refusals", () => {
  it("turns a role refusal into plain text and refreshes nothing", async () => {
    fakeSupabase("online_staff", { code: "42501", message: "permission denied for table orders" });
    const result = await changeOrderStatus(undefined, form({ ...valid, to: "cancelled" }));
    expect(result).toEqual({ error: "You are not allowed to make this change." });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("tells the person a stale page has changed", async () => {
    fakeSupabase("owner", { code: "23514", message: "order:bad_transition" });
    expect((await changeOrderStatus(undefined, form(valid)))?.error).toMatch(/has changed/);
  });

  it("names the short product for out of stock", async () => {
    fakeSupabase("owner", { code: "23514", message: "order:out_of_stock", details: PRODUCT });
    expect(await changeOrderStatus(undefined, form({ ...valid, branchId: SHOP }))).toEqual({
      error: '"Steel pipe" does not have enough stock at this branch.',
      field: "branchId",
      productId: PRODUCT,
    });
  });

  it("never shows database text", async () => {
    fakeSupabase("owner", { code: "XX000", message: 'relation "orders" exploded' });
    const result = await changeOrderStatus(undefined, form(valid));
    expect(result).toEqual({ error: "We could not change the order. Please try again." });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

const review = { orderId: ORDER, decision: "approved", reason: "" };

describe("reviewPaymentSlip: who may call it", () => {
  it.each(["cashier", "online_staff"])("rejects %s before any database call", async (role) => {
    const { rpcCalls } = fakeSupabase(role);
    await expect(reviewPaymentSlip(undefined, form(review))).rejects.toThrow("REDIRECT:/admin/not-allowed");
    expect(rpcCalls).toEqual([]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("sends a signed-out visitor to the login page and a user with no profile to no-access", async () => {
    const anon = fakeSupabase("anon");
    await expect(reviewPaymentSlip(undefined, form(review))).rejects.toThrow("REDIRECT:/admin/login");
    expect(anon.rpcCalls).toEqual([]);
    const none = fakeSupabase(null);
    await expect(reviewPaymentSlip(undefined, form(review))).rejects.toThrow("REDIRECT:/admin/login?reason=no-access");
    expect(none.rpcCalls).toEqual([]);
  });
});

describe.each(["owner", "branch_manager"])("reviewPaymentSlip as %s", (role) => {
  it("calls review_payment_proof with the cleaned values and refreshes both pages", async () => {
    const { rpcCalls } = fakeSupabase(role);
    const result = await reviewPaymentSlip(undefined, form({ ...review, decision: "rejected", reason: "  Blurry " }));
    expect(result).toEqual({ done: "rejected" });
    expect(rpcCalls).toEqual([
      { fn: "review_payment_proof", args: { p_order_id: ORDER, p_decision: "rejected", p_reason: "Blurry" } },
    ]);
    expect(revalidatePath).toHaveBeenCalledWith(`/admin/orders/${ORDER}`);
    expect(revalidatePath).toHaveBeenCalledWith("/admin/orders");
  });

  it("sends an empty reason as null", async () => {
    const { rpcCalls } = fakeSupabase(role);
    await reviewPaymentSlip(undefined, form(review));
    expect(rpcCalls[0].args).toEqual({ p_order_id: ORDER, p_decision: "approved", p_reason: null });
  });
});

describe("reviewPaymentSlip: bad input and refusals", () => {
  it.each([
    ["a bad order id", { orderId: "nope" }],
    ["submitted as a decision", { decision: "submitted" }],
    ["no decision", { decision: "" }],
    ["a reason over 500 characters", { reason: "x".repeat(501) }],
  ])("refuses %s without calling the database", async (_label, change) => {
    const { rpcCalls } = fakeSupabase("owner");
    const result = await reviewPaymentSlip(undefined, form({ ...review, ...change }));
    expect(result?.error).toBeTruthy();
    expect(result?.done).toBeUndefined();
    expect(rpcCalls).toEqual([]);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("points a long reason at the reason box", async () => {
    fakeSupabase("owner");
    expect((await reviewPaymentSlip(undefined, form({ ...review, reason: "x".repeat(501) })))?.field).toBe("reason");
  });

  it("turns a stale review into plain text and refreshes nothing", async () => {
    fakeSupabase("owner", { code: "23514", message: "order:bad_transition" });
    const result = await reviewPaymentSlip(undefined, form(review));
    expect(result?.error).toMatch(/already been reviewed/);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("turns a role refusal into plain text and never shows database text", async () => {
    fakeSupabase("branch_manager", { code: "42501", message: "permission denied for function review_payment_proof" });
    const result = await reviewPaymentSlip(undefined, form(review));
    expect(result?.error).toMatch(/not allowed/);
    expect(result?.error).not.toMatch(/permission denied/);
  });
});
