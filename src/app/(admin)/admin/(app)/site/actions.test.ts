import { beforeEach, describe, expect, it, vi } from "vitest";

// The REAL requireRole() runs here; only its inputs (session, DB, Next
// navigation and cache) are faked. So these tests prove a non-owner is
// rejected BEFORE any write or file removal is attempted.
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { revalidatePath, updateTag } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  addFeaturedProduct,
  createBanner,
  deleteBanner,
  removeFeaturedProduct,
  setBannerActive,
  setFeaturedOrder,
  updateBanner,
} from "./actions";

const ID = "6f1f8b6e-6c5c-4d1c-9a4e-2b1f3c4d5e6f";
const FILE = "0b6c2f0e-3c8a-4f6e-8d2a-5a1b7c9d4e10";
const OTHER = "11111111-1111-4111-8111-111111111111";
const NEW_PATH = `banners/${ID}/${FILE}.png`;
const OLD_PATH = `banners/${ID}/${OTHER}.jpg`;

type Call = { op: string; table: string; payload?: unknown };

type Options = {
  writeError?: { code: string; message: string };
  current?: { image_path: string } | null;
  affected?: number;
};

/** Fake session client: signed in as `role` (null = signed in without a staff profile). */
function fakeSupabase(role: string | null, options: Options = {}) {
  const calls: Call[] = [];
  const removed: string[][] = [];
  const profile = role ? { user_id: "u1", full_name: "Tester", role } : null;
  const { writeError, affected = 1 } = options;
  const current = options.current === undefined ? { image_path: OLD_PATH } : options.current;
  const rows = (row: unknown) =>
    writeError
      ? { data: null, error: writeError }
      : { data: Array.from({ length: affected }, () => row), error: null };

  const client = {
    auth: {
      getUser: async () => ({ data: { user: { id: "u1", email: "t@example.com" } }, error: null }),
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () =>
            table === "staff_profiles"
              ? { data: profile, error: null }
              : (calls.push({ op: "read", table }), { data: current, error: null }),
        }),
      }),
      insert: (payload: unknown) => {
        calls.push({ op: "insert", table, payload });
        return Promise.resolve({ error: writeError ?? null });
      },
      update: (payload: unknown) => {
        calls.push({ op: "update", table, payload });
        return { eq: () => ({ select: async () => rows({ id: ID }) }) };
      },
      delete: () => {
        calls.push({ op: "delete", table });
        return { eq: () => ({ select: async () => rows({ image_path: OLD_PATH }) }) };
      },
    }),
    storage: {
      from: (bucket: string) => ({
        remove: async (paths: string[]) => {
          expect(bucket).toBe("site-images");
          removed.push(paths);
          return { data: [], error: null };
        },
      }),
    },
  };
  vi.mocked(createClient).mockResolvedValue(client as never);
  return { calls, removed };
}

function form(values: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

const valid = {
  id: ID,
  title: "  Summer sale ",
  subtitle: "",
  linkUrl: "/products",
  imagePath: NEW_PATH,
  sortOrder: "2",
  isActive: "on",
};
const row = {
  title: "Summer sale",
  subtitle: null,
  link_url: "/products",
  image_path: NEW_PATH,
  sort_order: 2,
  is_active: true,
};

beforeEach(() => vi.clearAllMocks());

describe.each(["branch_manager", "cashier", "online_staff"])("as %s", (role) => {
  it("every action is rejected and touches nothing", async () => {
    const { calls, removed } = fakeSupabase(role);
    const notAllowed = "REDIRECT:/admin/not-allowed";
    await expect(createBanner(undefined, form(valid))).rejects.toThrow(notAllowed);
    await expect(updateBanner(undefined, form(valid))).rejects.toThrow(notAllowed);
    await expect(setBannerActive(form({ id: ID, active: "false" }))).rejects.toThrow(notAllowed);
    await expect(deleteBanner(form({ id: ID }))).rejects.toThrow(notAllowed);
    expect(calls).toEqual([]);
    expect(removed).toEqual([]);
    expect(updateTag).not.toHaveBeenCalled();
  });
});

describe("signed in without an active staff profile", () => {
  it("every action is rejected and touches nothing", async () => {
    const { calls, removed } = fakeSupabase(null);
    const noAccess = "REDIRECT:/admin/login?reason=no-access";
    await expect(createBanner(undefined, form(valid))).rejects.toThrow(noAccess);
    await expect(updateBanner(undefined, form(valid))).rejects.toThrow(noAccess);
    await expect(setBannerActive(form({ id: ID, active: "true" }))).rejects.toThrow(noAccess);
    await expect(deleteBanner(form({ id: ID }))).rejects.toThrow(noAccess);
    expect(calls).toEqual([]);
    expect(removed).toEqual([]);
  });
});

describe("as owner", () => {
  it("createBanner inserts the trimmed banner with its id, expires the home page and goes back", async () => {
    const { calls } = fakeSupabase("owner");
    await expect(createBanner(undefined, form(valid))).rejects.toThrow("REDIRECT:/admin/site");
    expect(calls).toEqual([{ op: "insert", table: "site_banners", payload: { id: ID, ...row } }]);
    expect(updateTag).toHaveBeenCalledWith("site-content");
    expect(revalidatePath).toHaveBeenCalledWith("/admin/site");
  });

  it("createBanner with an unticked box saves the banner switched off", async () => {
    const { calls } = fakeSupabase("owner");
    const { isActive: _a, ...unticked } = valid;
    void _a;
    await expect(createBanner(undefined, form(unticked))).rejects.toThrow("REDIRECT:/admin/site");
    expect(calls[0].payload).toMatchObject({ is_active: false });
  });

  it.each([
    ["title", { title: " " }],
    ["linkUrl", { linkUrl: "javascript:alert(1)" }],
    ["linkUrl", { linkUrl: "//evil.example" }],
    ["imagePath", { imagePath: "" }],
    ["imagePath", { imagePath: `banners/${OTHER}/${FILE}.png` }],
    ["sortOrder", { sortOrder: "5000" }],
  ])("createBanner returns a %s field error, keeps the values and writes nothing", async (field, over) => {
    const { calls } = fakeSupabase("owner");
    const input: Record<string, string> = { ...valid, ...over };
    const result = await createBanner(undefined, form(input));
    expect(result?.fieldErrors?.[field]).toBeDefined();
    expect(result?.values).toMatchObject({ title: input.title, linkUrl: input.linkUrl });
    expect(calls).toEqual([]);
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("createBanner reports a second save of the same banner and hides the database text", async () => {
    fakeSupabase("owner", { writeError: { code: "23505", message: "duplicate key secret" } });
    const result = await createBanner(undefined, form(valid));
    expect(result?.error).toMatch(/already saved/);
    expect(JSON.stringify(result)).not.toContain("secret");
  });

  it("createBanner reports any other failure without the database text", async () => {
    fakeSupabase("owner", { writeError: { code: "23514", message: "check secret" } });
    const result = await createBanner(undefined, form(valid));
    expect(result?.error).toMatch(/Could not save/);
    expect(JSON.stringify(result)).not.toContain("secret");
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("updateBanner with a new image saves it and removes the old file", async () => {
    const { calls, removed } = fakeSupabase("owner");
    await expect(updateBanner(undefined, form(valid))).rejects.toThrow("REDIRECT:/admin/site");
    expect(calls).toEqual([
      { op: "read", table: "site_banners" },
      { op: "update", table: "site_banners", payload: row },
    ]);
    expect(removed).toEqual([[OLD_PATH]]);
    expect(updateTag).toHaveBeenCalledWith("site-content");
  });

  it("updateBanner with the same image keeps the file", async () => {
    const { removed } = fakeSupabase("owner", { current: { image_path: NEW_PATH } });
    await expect(updateBanner(undefined, form(valid))).rejects.toThrow("REDIRECT:/admin/site");
    expect(removed).toEqual([]);
  });

  it("updateBanner for an unknown banner says so and removes nothing", async () => {
    const { calls, removed } = fakeSupabase("owner", { current: null });
    const result = await updateBanner(undefined, form(valid));
    expect(result?.error).toBe("Banner not found.");
    expect(calls).toEqual([{ op: "read", table: "site_banners" }]);
    expect(removed).toEqual([]);
  });

  it("updateBanner keeps the old file when the save fails", async () => {
    const { removed } = fakeSupabase("owner", { writeError: { code: "XX000", message: "boom" } });
    const result = await updateBanner(undefined, form(valid));
    expect(result?.error).toMatch(/Could not save/);
    expect(removed).toEqual([]);
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("setBannerActive switches the banner and expires the home page", async () => {
    const { calls } = fakeSupabase("owner");
    await setBannerActive(form({ id: ID, active: "false" }));
    expect(calls).toEqual([{ op: "update", table: "site_banners", payload: { is_active: false } }]);
    expect(updateTag).toHaveBeenCalledWith("site-content");
  });

  it.each([
    [{ id: "x", active: "true" }],
    [{ id: ID, active: "yes" }],
  ])("setBannerActive refuses %j", async (input) => {
    const { calls } = fakeSupabase("owner");
    await expect(setBannerActive(form(input))).rejects.toThrow("Invalid request.");
    expect(calls).toEqual([]);
  });

  it("setBannerActive throws when no row changed", async () => {
    fakeSupabase("owner", { affected: 0 });
    await expect(setBannerActive(form({ id: ID, active: "true" }))).rejects.toThrow(
      "Could not update the banner.",
    );
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("deleteBanner removes the row, then its image file", async () => {
    const { calls, removed } = fakeSupabase("owner");
    await deleteBanner(form({ id: ID }));
    expect(calls).toEqual([{ op: "delete", table: "site_banners" }]);
    expect(removed).toEqual([[OLD_PATH]]);
    expect(updateTag).toHaveBeenCalledWith("site-content");
  });

  it("deleteBanner removes no file when nothing was deleted", async () => {
    const { removed } = fakeSupabase("owner", { affected: 0 });
    await expect(deleteBanner(form({ id: ID }))).rejects.toThrow("Could not delete the banner.");
    expect(removed).toEqual([]);
  });

  it("deleteBanner refuses a bad id without touching the database", async () => {
    const { calls } = fakeSupabase("owner");
    await expect(deleteBanner(form({ id: "../x" }))).rejects.toThrow("Invalid request.");
    expect(calls).toEqual([]);
  });
});

describe("featured products", () => {
  const PRODUCT = "22222222-2222-4222-8222-222222222222";
  const add = { productId: PRODUCT, sortOrder: "3" };

  it.each(["branch_manager", "cashier", "online_staff", null])("as %s every action is rejected and writes nothing", async (role) => {
    const { calls } = fakeSupabase(role);
    const target = role ? "REDIRECT:/admin/not-allowed" : "REDIRECT:/admin/login?reason=no-access";
    await expect(addFeaturedProduct(undefined, form(add))).rejects.toThrow(target);
    await expect(setFeaturedOrder(undefined, form(add))).rejects.toThrow(target);
    await expect(removeFeaturedProduct(form({ productId: PRODUCT }))).rejects.toThrow(target);
    expect(calls).toEqual([]);
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("owner adds a product with its order and the home page is expired", async () => {
    const { calls } = fakeSupabase("owner");
    await expect(addFeaturedProduct(undefined, form(add))).resolves.toEqual({ saved: true });
    expect(calls).toEqual([
      { op: "insert", table: "featured_products", payload: { product_id: PRODUCT, sort_order: 3 } },
    ]);
    expect(updateTag).toHaveBeenCalledWith("site-content");
  });

  it("an empty order means 0", async () => {
    const { calls } = fakeSupabase("owner");
    await addFeaturedProduct(undefined, form({ productId: PRODUCT, sortOrder: "" }));
    expect(calls[0].payload).toEqual({ product_id: PRODUCT, sort_order: 0 });
  });

  it.each([
    ["productId", { productId: "", sortOrder: "1" }],
    ["sortOrder", { productId: PRODUCT, sortOrder: "1001" }],
    ["sortOrder", { productId: PRODUCT, sortOrder: "x" }],
  ])("adding returns a %s field error and writes nothing", async (field, input) => {
    const { calls } = fakeSupabase("owner");
    const result = await addFeaturedProduct(undefined, form(input));
    expect(result?.fieldErrors?.[field]).toBeDefined();
    expect(calls).toEqual([]);
  });

  it.each([
    ["23505", /already featured/],
    ["23503", /existing product/],
  ])("adding reports %s as a product field error", async (code, message) => {
    fakeSupabase("owner", { writeError: { code, message: "secret" } });
    const result = await addFeaturedProduct(undefined, form(add));
    expect(result?.fieldErrors?.productId?.[0]).toMatch(message);
    expect(JSON.stringify(result)).not.toContain("secret");
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("adding reports any other failure without the database text", async () => {
    fakeSupabase("owner", { writeError: { code: "XX000", message: "secret" } });
    const result = await addFeaturedProduct(undefined, form(add));
    expect(result?.error).toMatch(/Could not add/);
    expect(JSON.stringify(result)).not.toContain("secret");
  });

  it("owner changes the order", async () => {
    const { calls } = fakeSupabase("owner");
    await expect(
      setFeaturedOrder(undefined, form({ productId: PRODUCT, sortOrder: "-7" })),
    ).resolves.toEqual({ saved: true });
    expect(calls).toEqual([{ op: "update", table: "featured_products", payload: { sort_order: -7 } }]);
    expect(updateTag).toHaveBeenCalledWith("site-content");
  });

  it("changing the order of a product no longer featured says so", async () => {
    fakeSupabase("owner", { affected: 0 });
    const result = await setFeaturedOrder(undefined, form(add));
    expect(result?.error).toMatch(/no longer featured/);
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("a bad order is a field error with no write", async () => {
    const { calls } = fakeSupabase("owner");
    const result = await setFeaturedOrder(undefined, form({ productId: PRODUCT, sortOrder: "1.5" }));
    expect(result?.fieldErrors?.sortOrder).toBeDefined();
    expect(calls).toEqual([]);
  });

  it("owner removes a product", async () => {
    const { calls, removed } = fakeSupabase("owner");
    await removeFeaturedProduct(form({ productId: PRODUCT }));
    expect(calls).toEqual([{ op: "delete", table: "featured_products" }]);
    expect(removed).toEqual([]); // no file involved
    expect(updateTag).toHaveBeenCalledWith("site-content");
  });

  it("removing refuses a bad id and reports a database failure", async () => {
    const { calls } = fakeSupabase("owner");
    await expect(removeFeaturedProduct(form({ productId: "x" }))).rejects.toThrow("Invalid request.");
    expect(calls).toEqual([]);
    fakeSupabase("owner", { writeError: { code: "XX000", message: "boom" } });
    await expect(removeFeaturedProduct(form({ productId: PRODUCT }))).rejects.toThrow(
      "Could not remove the product.",
    );
  });
});
