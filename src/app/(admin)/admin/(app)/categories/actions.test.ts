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
import { createCategory, setCategoryActive, updateCategory } from "./actions";

const ID = "6f1f8b6e-6c5c-4d1c-9a4e-2b1f3c4d5e6f";
const UNIQUE_VIOLATION = "23505";

/** Fake session client: signed in as `role` (null = signed in without a staff profile). */
function fakeSupabase(role: string | null, writeError?: { code: string; message: string }) {
  const writes: string[] = [];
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
      insert: () => {
        writes.push(`insert:${table}`);
        return Promise.resolve({ error: writeError ?? null });
      },
      update: () => {
        writes.push(`update:${table}`);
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

const validNew = { name: "Cables" };
const validEdit = { id: ID, name: "Cables" };
const toggle = { id: ID, active: "false" };

beforeEach(() => vi.clearAllMocks());

describe.each(["branch_manager", "cashier", "online_staff"])("as %s", (role) => {
  it("createCategory is rejected and writes nothing", async () => {
    const writes = fakeSupabase(role);
    await expect(createCategory(undefined, form(validNew))).rejects.toThrow(
      "REDIRECT:/admin/not-allowed",
    );
    expect(writes).toEqual([]);
  });

  it("updateCategory is rejected and writes nothing", async () => {
    const writes = fakeSupabase(role);
    await expect(updateCategory(undefined, form(validEdit))).rejects.toThrow(
      "REDIRECT:/admin/not-allowed",
    );
    expect(writes).toEqual([]);
  });

  it("setCategoryActive is rejected and writes nothing", async () => {
    const writes = fakeSupabase(role);
    await expect(setCategoryActive(form(toggle))).rejects.toThrow(
      "REDIRECT:/admin/not-allowed",
    );
    expect(writes).toEqual([]);
  });
});

describe("signed in without an active staff profile", () => {
  it("every action is rejected and writes nothing", async () => {
    const writes = fakeSupabase(null);
    await expect(createCategory(undefined, form(validNew))).rejects.toThrow(
      "REDIRECT:/admin/login?reason=no-access",
    );
    await expect(updateCategory(undefined, form(validEdit))).rejects.toThrow(
      "REDIRECT:/admin/login?reason=no-access",
    );
    await expect(setCategoryActive(form(toggle))).rejects.toThrow(
      "REDIRECT:/admin/login?reason=no-access",
    );
    expect(writes).toEqual([]);
  });
});

describe("as owner", () => {
  it("createCategory writes and goes back to the list", async () => {
    const writes = fakeSupabase("owner");
    await expect(createCategory(undefined, form(validNew))).rejects.toThrow(
      "REDIRECT:/admin/categories",
    );
    expect(writes).toEqual(["insert:categories"]);
  });

  it("createCategory with invalid input returns field errors and writes nothing", async () => {
    const writes = fakeSupabase("owner");
    const result = await createCategory(undefined, form({ name: "  " }));
    expect(result?.fieldErrors?.name).toBeDefined();
    expect(writes).toEqual([]);
  });

  it("createCategory reports a duplicate name as a field error", async () => {
    fakeSupabase("owner", { code: UNIQUE_VIOLATION, message: "duplicate" });
    const result = await createCategory(undefined, form(validNew));
    expect(result?.fieldErrors?.name?.[0]).toMatch(/already exists/);
  });

  it("updateCategory writes and goes back to the list", async () => {
    const writes = fakeSupabase("owner");
    await expect(updateCategory(undefined, form(validEdit))).rejects.toThrow(
      "REDIRECT:/admin/categories",
    );
    expect(writes).toEqual(["update:categories"]);
  });

  it("setCategoryActive updates the category", async () => {
    const writes = fakeSupabase("owner");
    await setCategoryActive(form(toggle));
    expect(writes).toEqual(["update:categories"]);
  });
});
