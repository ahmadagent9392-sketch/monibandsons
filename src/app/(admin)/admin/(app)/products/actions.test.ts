import { beforeEach, describe, expect, it, vi } from "vitest";

// The REAL requireRole() runs here; only its inputs (session, DB, Next
// navigation) are faked. So these tests prove a non-owner is rejected BEFORE
// any write is attempted.
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { createClient } from "@/lib/supabase/server";
import { createProduct, setProductActive, setProductImage, updateProduct } from "./actions";

const ID = "6f1f8b6e-6c5c-4d1c-9a4e-2b1f3c4d5e6f";
const CATEGORY_ID = "0b6c2f0e-3c8a-4f6e-8d2a-5a1b7c9d4e10";
const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";

type Write = { op: "insert" | "update"; table: string; payload: unknown };

/** Fake session client: signed in as `role` (null = signed in without a staff profile). */
function fakeSupabase(role: string | null, writeError?: { code: string; message: string }) {
  const writes: Write[] = [];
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
      insert: (payload: unknown) => {
        writes.push({ op: "insert", table, payload });
        return Promise.resolve({ error: writeError ?? null });
      },
      update: (payload: unknown) => {
        writes.push({ op: "update", table, payload });
        return {
          eq: () => ({
            select: async () =>
              writeError
                ? { data: null, error: writeError }
                : { data: [{ id: ID }], error: null },
          }),
        };
      },
    }),
  };
  vi.mocked(createClient).mockResolvedValue(client as never);
  return writes;
}

function form(values: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

const validNew = {
  name: "Copper Wire",
  categoryId: CATEGORY_ID,
  description: "",
  unit: "metre",
  retailPricePaisa: "1,234.50",
};
const validEdit = { id: ID, ...validNew };
const toggle = { id: ID, active: "false" };
const OWN_IMAGE = { id: ID, path: `${ID}/${CATEGORY_ID}.png` };

beforeEach(() => vi.clearAllMocks());

describe.each(["branch_manager", "cashier", "online_staff"])("as %s", (role) => {
  it("createProduct is rejected and writes nothing", async () => {
    const writes = fakeSupabase(role);
    await expect(createProduct(undefined, form(validNew))).rejects.toThrow(
      "REDIRECT:/admin/not-allowed",
    );
    expect(writes).toEqual([]);
  });

  it("updateProduct is rejected and writes nothing", async () => {
    const writes = fakeSupabase(role);
    await expect(updateProduct(undefined, form(validEdit))).rejects.toThrow(
      "REDIRECT:/admin/not-allowed",
    );
    expect(writes).toEqual([]);
  });

  it("setProductActive is rejected and writes nothing", async () => {
    const writes = fakeSupabase(role);
    await expect(setProductActive(form(toggle))).rejects.toThrow("REDIRECT:/admin/not-allowed");
    expect(writes).toEqual([]);
  });

  it("setProductImage is rejected and writes nothing", async () => {
    const writes = fakeSupabase(role);
    await expect(setProductImage(OWN_IMAGE)).rejects.toThrow("REDIRECT:/admin/not-allowed");
    expect(writes).toEqual([]);
  });
});

describe("signed in without an active staff profile", () => {
  it("every action is rejected and writes nothing", async () => {
    const writes = fakeSupabase(null);
    await expect(createProduct(undefined, form(validNew))).rejects.toThrow(
      "REDIRECT:/admin/login?reason=no-access",
    );
    await expect(updateProduct(undefined, form(validEdit))).rejects.toThrow(
      "REDIRECT:/admin/login?reason=no-access",
    );
    await expect(setProductActive(form(toggle))).rejects.toThrow(
      "REDIRECT:/admin/login?reason=no-access",
    );
    await expect(setProductImage(OWN_IMAGE)).rejects.toThrow(
      "REDIRECT:/admin/login?reason=no-access",
    );
    expect(writes).toEqual([]);
  });
});

describe("as owner", () => {
  it("createProduct stores the price as integer paisa and goes back to the list", async () => {
    const writes = fakeSupabase("owner");
    await expect(createProduct(undefined, form(validNew))).rejects.toThrow(
      "REDIRECT:/admin/products",
    );
    expect(writes).toEqual([
      {
        op: "insert",
        table: "products",
        payload: {
          name: "Copper Wire",
          category_id: CATEGORY_ID,
          description: null,
          unit: "metre",
          retail_price_paisa: 123450,
        },
      },
    ]);
  });

  it("createProduct with an invalid price returns a field error and writes nothing", async () => {
    const writes = fakeSupabase("owner");
    const result = await createProduct(
      undefined,
      form({ ...validNew, retailPricePaisa: "12.345" }),
    );
    expect(result?.fieldErrors?.retailPricePaisa).toBeDefined();
    expect(writes).toEqual([]);
  });

  it("createProduct without a category returns a field error and writes nothing", async () => {
    const writes = fakeSupabase("owner");
    const result = await createProduct(undefined, form({ ...validNew, categoryId: "" }));
    expect(result?.fieldErrors?.categoryId).toBeDefined();
    expect(writes).toEqual([]);
  });

  it("createProduct reports a duplicate name as a field error", async () => {
    fakeSupabase("owner", { code: UNIQUE_VIOLATION, message: "duplicate" });
    const result = await createProduct(undefined, form(validNew));
    expect(result?.fieldErrors?.name?.[0]).toMatch(/already exists/);
  });

  it("createProduct reports a missing category row as a field error", async () => {
    fakeSupabase("owner", { code: FOREIGN_KEY_VIOLATION, message: "fk" });
    const result = await createProduct(undefined, form(validNew));
    expect(result?.fieldErrors?.categoryId).toBeDefined();
  });

  it("updateProduct sends the new price in paisa (the trigger then logs the change)", async () => {
    const writes = fakeSupabase("owner");
    await expect(
      updateProduct(undefined, form({ ...validEdit, retailPricePaisa: "99.5" })),
    ).rejects.toThrow("REDIRECT:/admin/products");
    expect(writes).toHaveLength(1);
    expect(writes[0]).toMatchObject({
      op: "update",
      table: "products",
      payload: { retail_price_paisa: 9950 },
    });
    // The id selects the row; it is never part of the updated columns.
    expect(writes[0].payload).not.toHaveProperty("id");
  });

  it("setProductActive updates the product", async () => {
    const writes = fakeSupabase("owner");
    await setProductActive(form(toggle));
    expect(writes).toEqual([
      { op: "update", table: "products", payload: { is_active: false } },
    ]);
  });

  it("setProductImage records the path of the product's own image", async () => {
    const writes = fakeSupabase("owner");
    await expect(setProductImage(OWN_IMAGE)).resolves.toEqual({});
    expect(writes).toEqual([
      { op: "update", table: "products", payload: { image_path: OWN_IMAGE.path } },
    ]);
  });

  it("setProductImage with null removes the image", async () => {
    const writes = fakeSupabase("owner");
    await expect(setProductImage({ id: ID, path: null })).resolves.toEqual({});
    expect(writes).toEqual([{ op: "update", table: "products", payload: { image_path: null } }]);
  });

  it("setProductImage refuses a path in another product's folder and writes nothing", async () => {
    const writes = fakeSupabase("owner");
    const result = await setProductImage({ id: ID, path: `${CATEGORY_ID}/${ID}.png` });
    expect(result.error).toBeDefined();
    expect(writes).toEqual([]);
  });

  it("setProductImage reports a database failure", async () => {
    fakeSupabase("owner", { code: "XX000", message: "boom" });
    const result = await setProductImage(OWN_IMAGE);
    expect(result.error).toMatch(/Could not save/);
  });
});
