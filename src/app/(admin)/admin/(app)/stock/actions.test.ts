import { beforeEach, describe, expect, it, vi } from "vitest";

// The REAL requireRole() runs here; only its inputs (session, DB, Next
// navigation) are faked. So these tests prove a cashier/online_staff is
// rejected BEFORE any stock function is called.
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { createClient } from "@/lib/supabase/server";
import { adjustStock, clearThreshold, receiveStock, setThreshold } from "./actions";

const BRANCH = "0b6c2f0e-3c8a-4f6e-8d2a-5a1b7c9d4e10";
const PRODUCT_A = "6f1f8b6e-6c5c-4d1c-9a4e-2b1f3c4d5e6f";
const PRODUCT_B = "7a2f9c7f-7d6d-4e2d-8b5f-3c2a4d5e6f70";

let tableWrites: TableWrite[] = [];

type RpcCall = { fn: string; args: unknown };
type TableWrite = { op: "upsert" | "delete"; table: string; payload?: unknown; filters?: unknown[] };

/** Fake session client: signed in as `role` (null = no staff profile). */
function fakeSupabase(role: string | null, rpcError?: { code: string; message: string }) {
  const calls: RpcCall[] = [];
  const writes: TableWrite[] = [];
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
      upsert: (payload: unknown) => {
        writes.push({ op: "upsert", table, payload });
        return {
          select: async () =>
            rpcError ? { data: null, error: rpcError } : { data: [{ branch_id: BRANCH }], error: null },
        };
      },
      delete: () => {
        const filters: unknown[] = [];
        writes.push({ op: "delete", table, filters });
        const chain = {
          eq: (col: string, val: unknown) => {
            filters.push([col, val]);
            return chain;
          },
          select: async () => (rpcError ? { data: null, error: rpcError } : { data: [], error: null }),
        };
        return chain;
      },
    }),
    rpc: async (fn: string, args: unknown) => {
      calls.push({ fn, args });
      return { data: null, error: rpcError ?? null };
    },
  };
  vi.mocked(createClient).mockResolvedValue(client as never);
  tableWrites = writes;
  return calls;
}

function form(fields: [string, string][]) {
  const fd = new FormData();
  for (const [k, v] of fields) fd.append(k, v);
  return fd;
}

const valid = (): [string, string][] => [
  ["branchId", BRANCH],
  ["reference", "  bill 7 "],
  ["productId", PRODUCT_A],
  ["quantity", "1,250.500"],
  ["productId", PRODUCT_B],
  ["quantity", "3"],
  ["productId", ""], // blank rows are skipped
  ["quantity", ""],
];

beforeEach(() => vi.clearAllMocks());

describe.each(["cashier", "online_staff"])("as %s", (role) => {
  it("receiveStock is rejected and calls nothing", async () => {
    const calls = fakeSupabase(role);
    await expect(receiveStock(undefined, form(valid()))).rejects.toThrow(
      "REDIRECT:/admin/not-allowed",
    );
    expect(calls).toEqual([]);
  });
});

describe("signed in without an active staff profile", () => {
  it("receiveStock is rejected and calls nothing", async () => {
    const calls = fakeSupabase(null);
    await expect(receiveStock(undefined, form(valid()))).rejects.toThrow(
      "REDIRECT:/admin/login?reason=no-access",
    );
    expect(calls).toEqual([]);
  });
});

describe.each(["owner", "branch_manager"])("receiveStock as %s", (role) => {
  it("sends canonical quantities to record_purchase and goes back to the branch's stock", async () => {
    const calls = fakeSupabase(role);
    await expect(receiveStock(undefined, form(valid()))).rejects.toThrow(
      `REDIRECT:/admin/stock?branch=${BRANCH}`,
    );
    expect(calls).toEqual([
      {
        fn: "record_purchase",
        args: {
          p_branch_id: BRANCH,
          p_lines: [
            { product_id: PRODUCT_A, quantity: "1250.5" },
            { product_id: PRODUCT_B, quantity: "3" },
          ],
          p_reference: "bill 7",
        },
      },
    ]);
  });

  it("sends a null reference when it is blank", async () => {
    const calls = fakeSupabase(role);
    await expect(
      receiveStock(
        undefined,
        form([
          ["branchId", BRANCH],
          ["reference", ""],
          ["productId", PRODUCT_A],
          ["quantity", "2"],
        ]),
      ),
    ).rejects.toThrow("REDIRECT:");
    expect(calls[0].args).toMatchObject({ p_reference: null });
  });

  it.each(["0", "-2", "1.2345", "abc"])(
    "rejects quantity %j with a field error and calls nothing",
    async (quantity) => {
      const calls = fakeSupabase(role);
      const result = await receiveStock(
        undefined,
        form([
          ["branchId", BRANCH],
          ["productId", PRODUCT_A],
          ["quantity", quantity],
        ]),
      );
      expect(result?.fieldErrors?.lines).toBeDefined();
      expect(calls).toEqual([]);
    },
  );

  it("rejects an empty form (no lines) and calls nothing", async () => {
    const calls = fakeSupabase(role);
    const result = await receiveStock(
      undefined,
      form([
        ["branchId", BRANCH],
        ["productId", ""],
        ["quantity", ""],
      ]),
    );
    expect(result?.fieldErrors?.lines).toBeDefined();
    expect(calls).toEqual([]);
  });

  it("rejects a quantity typed without choosing a product", async () => {
    const calls = fakeSupabase(role);
    const result = await receiveStock(
      undefined,
      form([
        ["branchId", BRANCH],
        ["productId", ""],
        ["quantity", "5"],
      ]),
    );
    expect(result?.fieldErrors?.lines).toBeDefined();
    expect(calls).toEqual([]);
  });

  it("rejects the same product twice and calls nothing", async () => {
    const calls = fakeSupabase(role);
    const result = await receiveStock(
      undefined,
      form([
        ["branchId", BRANCH],
        ["productId", PRODUCT_A],
        ["quantity", "1"],
        ["productId", PRODUCT_A],
        ["quantity", "2"],
      ]),
    );
    expect(result?.fieldErrors?.lines).toBeDefined();
    expect(calls).toEqual([]);
  });

  it("rejects a missing branch", async () => {
    const calls = fakeSupabase(role);
    const result = await receiveStock(
      undefined,
      form([
        ["branchId", ""],
        ["productId", PRODUCT_A],
        ["quantity", "1"],
      ]),
    );
    expect(result?.fieldErrors?.branchId).toBeDefined();
    expect(calls).toEqual([]);
  });

  it("maps insufficient_privilege (a branch they are not linked to) to a friendly error", async () => {
    fakeSupabase(role, { code: "42501", message: "Not allowed to change stock at this branch" });
    const result = await receiveStock(undefined, form(valid()));
    expect(result?.error).toMatch(/not allowed/i);
  });

  it("shows the function's own message for check_violation", async () => {
    fakeSupabase(role, { code: "23514", message: "Product not found or inactive" });
    const result = await receiveStock(undefined, form(valid()));
    expect(result?.error).toBe("Product not found or inactive");
  });

  it("hides unknown database errors behind a generic message", async () => {
    fakeSupabase(role, { code: "XX000", message: "secret internal detail" });
    const result = await receiveStock(undefined, form(valid()));
    expect(result?.error).toMatch(/Could not save/);
    expect(result?.error).not.toMatch(/secret/);
  });
});

const adjustForm = (over: Record<string, string> = {}) =>
  form(
    Object.entries({
      branchId: BRANCH,
      productId: PRODUCT_A,
      quantity: "-2.5",
      reason: "  damaged in transit ",
      ...over,
    }),
  );

describe.each(["cashier", "online_staff"])("adjustStock as %s", (role) => {
  it("is rejected and calls nothing", async () => {
    const calls = fakeSupabase(role);
    await expect(adjustStock(undefined, adjustForm())).rejects.toThrow(
      "REDIRECT:/admin/not-allowed",
    );
    expect(calls).toEqual([]);
  });
});

describe.each(["owner", "branch_manager"])("adjustStock as %s", (role) => {
  it("sends the signed canonical quantity and trimmed reason to record_adjustment", async () => {
    const calls = fakeSupabase(role);
    await expect(adjustStock(undefined, adjustForm())).rejects.toThrow(
      `REDIRECT:/admin/stock?branch=${BRANCH}`,
    );
    expect(calls).toEqual([
      {
        fn: "record_adjustment",
        args: {
          p_branch_id: BRANCH,
          p_product_id: PRODUCT_A,
          p_quantity: "-2.5",
          p_reason: "damaged in transit",
        },
      },
    ]);
  });

  it("accepts an addition", async () => {
    const calls = fakeSupabase(role);
    await expect(adjustStock(undefined, adjustForm({ quantity: "4" }))).rejects.toThrow(
      "REDIRECT:",
    );
    expect(calls[0].args).toMatchObject({ p_quantity: "4" });
  });

  it.each([
    ["quantity", "0"],
    ["quantity", "-0"],
    ["quantity", "1.2345"],
    ["quantity", ""],
    ["reason", "   "],
    ["productId", ""],
    ["branchId", ""],
  ])("rejects %s = %j and calls nothing", async (field, value) => {
    const calls = fakeSupabase(role);
    const result = await adjustStock(undefined, adjustForm({ [field]: value }));
    expect(result?.fieldErrors?.[field]).toBeDefined();
    expect(calls).toEqual([]);
  });

  it("shows the below-zero message from the database as a form error", async () => {
    fakeSupabase(role, {
      code: "23514",
      message: "Stock cannot go below zero (on hand 1, change -5)",
    });
    const result = await adjustStock(undefined, adjustForm({ quantity: "-5" }));
    expect(result?.error).toMatch(/below zero/);
  });

  it("maps a branch they are not linked to to a friendly error", async () => {
    fakeSupabase(role, { code: "42501", message: "Not allowed to change stock at this branch" });
    const result = await adjustStock(undefined, adjustForm());
    expect(result?.error).toMatch(/not allowed/i);
  });
});

const thresholdForm = (over: Record<string, string> = {}) =>
  form(
    Object.entries({ branchId: BRANCH, productId: PRODUCT_A, minQuantity: "12.500", ...over }),
  );

describe.each(["cashier", "online_staff"])("thresholds as %s", (role) => {
  it("setThreshold is rejected and writes nothing", async () => {
    fakeSupabase(role);
    await expect(setThreshold(undefined, thresholdForm())).rejects.toThrow(
      "REDIRECT:/admin/not-allowed",
    );
    expect(tableWrites).toEqual([]);
  });

  it("clearThreshold is rejected and writes nothing", async () => {
    fakeSupabase(role);
    await expect(clearThreshold(thresholdForm())).rejects.toThrow("REDIRECT:/admin/not-allowed");
    expect(tableWrites).toEqual([]);
  });
});

describe.each(["owner", "branch_manager"])("thresholds as %s", (role) => {
  it("setThreshold upserts the canonical minimum with the caller as updated_by", async () => {
    fakeSupabase(role);
    await expect(setThreshold(undefined, thresholdForm())).resolves.toEqual({});
    expect(tableWrites).toEqual([
      {
        op: "upsert",
        table: "stock_thresholds",
        payload: {
          branch_id: BRANCH,
          product_id: PRODUCT_A,
          min_quantity: "12.5",
          updated_by: "u1",
        },
      },
    ]);
  });

  it("setThreshold accepts zero", async () => {
    fakeSupabase(role);
    await expect(setThreshold(undefined, thresholdForm({ minQuantity: "0" }))).resolves.toEqual({});
    expect(tableWrites[0]).toMatchObject({ payload: { min_quantity: "0" } });
  });

  it.each(["-1", "abc", "", "0.0001"])("setThreshold rejects %j and writes nothing", async (v) => {
    fakeSupabase(role);
    const result = await setThreshold(undefined, thresholdForm({ minQuantity: v }));
    expect(result?.fieldErrors?.minQuantity).toBeDefined();
    expect(tableWrites).toEqual([]);
  });

  it("setThreshold maps a denied write (other branch) to a friendly error", async () => {
    fakeSupabase(role, { code: "42501", message: "new row violates row-level security policy" });
    const result = await setThreshold(undefined, thresholdForm());
    expect(result?.error).toMatch(/not allowed/i);
  });

  it("clearThreshold deletes exactly that branch and product", async () => {
    fakeSupabase(role);
    await clearThreshold(thresholdForm());
    expect(tableWrites).toEqual([
      {
        op: "delete",
        table: "stock_thresholds",
        filters: [
          ["branch_id", BRANCH],
          ["product_id", PRODUCT_A],
        ],
      },
    ]);
  });

  it("clearThreshold rejects a malformed id and writes nothing", async () => {
    fakeSupabase(role);
    await expect(clearThreshold(thresholdForm({ productId: "nope" }))).rejects.toThrow(
      "Invalid request",
    );
    expect(tableWrites).toEqual([]);
  });
});
