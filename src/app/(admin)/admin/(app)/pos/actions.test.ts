import { beforeEach, describe, expect, it, vi } from "vitest";

// The REAL requireRole() runs here; only its inputs (session, DB, Next
// navigation) are faked. So these tests prove online_staff is rejected, and a
// cashier's discount is refused, BEFORE create_invoice is called.
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { createClient } from "@/lib/supabase/server";
import { createSale } from "./actions";

const BRANCH = "0b6c2f0e-3c8a-4f6e-8d2a-5a1b7c9d4e10";
const PRODUCT_A = "6f1f8b6e-6c5c-4d1c-9a4e-2b1f3c4d5e6f";
const PRODUCT_B = "7a2f9c7f-7d6d-4e2d-8b5f-3c2a4d5e6f70";
const INVOICE = "9c1e2d3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f";

type RpcCall = { fn: string; args: unknown };
type RpcResult = { data: unknown; error: { code: string; message: string } | null };

/** Fake session client: signed in as `role` (null = no staff profile). */
function fakeSupabase(role: string | null, result?: Partial<RpcResult>) {
  const calls: RpcCall[] = [];
  const profile = role ? { user_id: "u1", full_name: "Tester", role } : null;
  const client = {
    auth: {
      getUser: async () => ({
        data: { user: { id: "u1", email: "t@example.com" } },
        error: null,
      }),
    },
    from: (table: string) => ({
      select: () => ({
        eq: () =>
          table === "staff_profiles"
            ? { maybeSingle: async () => ({ data: profile, error: null }) }
            : Promise.resolve({ data: [], error: null }),
      }),
    }),
    rpc: async (fn: string, args: unknown) => {
      calls.push({ fn, args });
      return {
        data: [{ invoice_id: INVOICE, invoice_number: "SHOP-2026-000001" }],
        error: null,
        ...result,
      };
    },
  };
  vi.mocked(createClient).mockResolvedValue(client as never);
  return calls;
}

function form(fields: [string, string][]) {
  const fd = new FormData();
  for (const [k, v] of fields) fd.append(k, v);
  return fd;
}

const valid = (): [string, string][] => [
  ["branchId", BRANCH],
  ["productId", PRODUCT_A],
  ["quantity", "1,250.500"],
  ["productId", PRODUCT_B],
  ["quantity", "3"],
  ["productId", ""], // blank rows are skipped
  ["quantity", ""],
  ["cashReceived", "1,000"],
  ["customerName", "  Ali  "],
  ["customerPhone", ""],
];

const withDiscount = (discount: string): [string, string][] => [...valid(), ["discount", discount]];

beforeEach(() => vi.clearAllMocks());

describe("online_staff", () => {
  it("is rejected and calls nothing", async () => {
    const calls = fakeSupabase("online_staff");
    await expect(createSale(undefined, form(valid()))).rejects.toThrow(
      "REDIRECT:/admin/not-allowed",
    );
    expect(calls).toEqual([]);
  });
});

describe("signed in without an active staff profile", () => {
  it("is rejected and calls nothing", async () => {
    const calls = fakeSupabase(null);
    await expect(createSale(undefined, form(valid()))).rejects.toThrow(
      "REDIRECT:/admin/login?reason=no-access",
    );
    expect(calls).toEqual([]);
  });
});

describe.each(["owner", "branch_manager", "cashier"])("createSale as %s", (role) => {
  it("sends canonical values to create_invoice and opens the new invoice", async () => {
    const calls = fakeSupabase(role);
    await expect(createSale(undefined, form(valid()))).rejects.toThrow(
      `REDIRECT:/admin/pos/invoices/${INVOICE}`,
    );
    expect(calls).toEqual([
      {
        fn: "create_invoice",
        args: {
          p_branch_id: BRANCH,
          p_lines: [
            { product_id: PRODUCT_A, quantity: "1250.5" },
            { product_id: PRODUCT_B, quantity: "3" },
          ],
          p_discount_paisa: 0,
          p_cash_received_paisa: 100000,
          p_customer_name: "Ali",
          p_customer_phone: null,
        },
      },
    ]);
  });

  it("treats an empty discount box as no discount", async () => {
    const calls = fakeSupabase(role);
    await expect(createSale(undefined, form(withDiscount("  ")))).rejects.toThrow("REDIRECT:");
    expect(calls[0]?.args).toMatchObject({ p_discount_paisa: 0 });
  });

  it("treats a discount of 0 as no discount", async () => {
    const calls = fakeSupabase(role);
    await expect(createSale(undefined, form(withDiscount("0")))).rejects.toThrow("REDIRECT:");
    expect(calls[0]?.args).toMatchObject({ p_discount_paisa: 0 });
  });

  it("returns field errors for bad input and calls nothing", async () => {
    const calls = fakeSupabase(role);
    const result = await createSale(
      undefined,
      form([
        ["branchId", BRANCH],
        ["productId", PRODUCT_A],
        ["quantity", "0"],
      ]),
    );
    // A zero quantity is reported on the lines, and the missing cash on its own field.
    expect(result?.fieldErrors?.lines).toEqual([
      "Enter a quantity above zero, with at most 3 decimals.",
    ]);
    expect(result?.fieldErrors?.cashReceived).toBeDefined();
    expect(calls).toEqual([]);
  });

  it("needs at least one product", async () => {
    const calls = fakeSupabase(role);
    const result = await createSale(
      undefined,
      form([
        ["branchId", BRANCH],
        ["cashReceived", "100"],
      ]),
    );
    expect(result?.fieldErrors?.lines).toBeDefined();
    expect(calls).toEqual([]);
  });

  it("needs the cash received", async () => {
    const calls = fakeSupabase(role);
    const fields = valid().filter(([k]) => k !== "cashReceived");
    const result = await createSale(undefined, form(fields));
    expect(result?.fieldErrors?.cashReceived).toBeDefined();
    expect(calls).toEqual([]);
  });

  it("maps insufficient_privilege to a clear message", async () => {
    fakeSupabase(role, { data: null, error: { code: "42501", message: "raw db text" } });
    const result = await createSale(undefined, form(valid()));
    expect(result?.error).toBe("You are not allowed to make this sale at this branch.");
  });

  it("shows the database message for a check violation (e.g. below zero)", async () => {
    fakeSupabase(role, {
      data: null,
      error: { code: "23514", message: "Stock cannot go below zero (on hand 1, change -5)" },
    });
    const result = await createSale(undefined, form(valid()));
    expect(result?.error).toBe("Stock cannot go below zero (on hand 1, change -5)");
  });

  it("hides unexpected database errors behind a generic message", async () => {
    fakeSupabase(role, { data: null, error: { code: "XX000", message: "secret internals" } });
    const result = await createSale(undefined, form(valid()));
    expect(result?.error).toBe("Could not save the sale. Please try again.");
  });

  it("does not redirect when the function returns no invoice", async () => {
    fakeSupabase(role, { data: [] });
    const result = await createSale(undefined, form(valid()));
    expect(result?.error).toBe("Could not save the sale. Please try again.");
  });
});

describe.each(["owner", "branch_manager"])("discount as %s", (role) => {
  it("is converted to paisa and sent", async () => {
    const calls = fakeSupabase(role);
    await expect(createSale(undefined, form(withDiscount("50.5")))).rejects.toThrow(
      "REDIRECT:/admin/pos/invoices/",
    );
    expect(calls[0]?.args).toMatchObject({ p_discount_paisa: 5050 });
  });

  it.each(["-5", "1.234", "abc"])("rejects the discount %j and calls nothing", async (discount) => {
    const calls = fakeSupabase(role);
    const result = await createSale(undefined, form(withDiscount(discount)));
    expect(result?.fieldErrors?.discount).toBeDefined();
    expect(calls).toEqual([]);
  });
});

describe("discount as cashier", () => {
  it("is refused with a clear message before any call is made", async () => {
    const calls = fakeSupabase("cashier");
    const result = await createSale(undefined, form(withDiscount("50")));
    expect(result?.fieldErrors?.discount).toEqual([
      "Only a manager or the owner can give a discount.",
    ]);
    expect(calls).toEqual([]);
  });

  it("is refused even for a tiny discount", async () => {
    const calls = fakeSupabase("cashier");
    const result = await createSale(undefined, form(withDiscount("0.01")));
    expect(result?.fieldErrors?.discount).toBeDefined();
    expect(calls).toEqual([]);
  });
});
