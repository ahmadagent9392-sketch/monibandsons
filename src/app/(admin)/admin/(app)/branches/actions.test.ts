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
import { createBranch, setBranchActive, updateBranch } from "./actions";

const ID = "6f1f8b6e-6c5c-4d1c-9a4e-2b1f3c4d5e6f";

/** Fake session client: signed in as `role` (null = signed in without a staff profile). */
function fakeSupabase(role: string | null) {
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
        return Promise.resolve({ error: null });
      },
      update: () => {
        writes.push(`update:${table}`);
        return {
          eq: () => ({ select: async () => ({ data: [{ id: ID }], error: null }) }),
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

const validNew = { name: "Test Branch", code: "TEST", kind: "shop" };
const validEdit = { id: ID, name: "Test Branch", code: "TEST", kind: "shop" };
const toggle = { id: ID, active: "false" };

beforeEach(() => vi.clearAllMocks());

describe.each(["branch_manager", "cashier", "online_staff"])("as %s", (role) => {
  it("createBranch is rejected and writes nothing", async () => {
    const writes = fakeSupabase(role);
    await expect(createBranch(undefined, form(validNew))).rejects.toThrow(
      "REDIRECT:/admin/not-allowed",
    );
    expect(writes).toEqual([]);
  });

  it("updateBranch is rejected and writes nothing", async () => {
    const writes = fakeSupabase(role);
    await expect(updateBranch(undefined, form(validEdit))).rejects.toThrow(
      "REDIRECT:/admin/not-allowed",
    );
    expect(writes).toEqual([]);
  });

  it("setBranchActive is rejected and writes nothing", async () => {
    const writes = fakeSupabase(role);
    await expect(setBranchActive(form(toggle))).rejects.toThrow(
      "REDIRECT:/admin/not-allowed",
    );
    expect(writes).toEqual([]);
  });
});

describe("signed in without an active staff profile", () => {
  it("every action is rejected and writes nothing", async () => {
    const writes = fakeSupabase(null);
    await expect(createBranch(undefined, form(validNew))).rejects.toThrow(
      "REDIRECT:/admin/login?reason=no-access",
    );
    await expect(updateBranch(undefined, form(validEdit))).rejects.toThrow(
      "REDIRECT:/admin/login?reason=no-access",
    );
    await expect(setBranchActive(form(toggle))).rejects.toThrow(
      "REDIRECT:/admin/login?reason=no-access",
    );
    expect(writes).toEqual([]);
  });
});

describe("as owner", () => {
  it("createBranch writes and goes back to the list", async () => {
    const writes = fakeSupabase("owner");
    await expect(createBranch(undefined, form(validNew))).rejects.toThrow(
      "REDIRECT:/admin/branches",
    );
    expect(writes).toEqual(["insert:branches"]);
  });

  it("createBranch with invalid input returns field errors and writes nothing", async () => {
    const writes = fakeSupabase("owner");
    const result = await createBranch(undefined, form({ name: "  ", code: "TEST", kind: "shop" }));
    expect(result?.fieldErrors?.name).toBeDefined();
    expect(writes).toEqual([]);
  });

  it("createBranch with a bad code returns a code error and writes nothing", async () => {
    const writes = fakeSupabase("owner");
    const result = await createBranch(
      undefined,
      form({ name: "Test Branch", code: "no spaces!", kind: "shop" }),
    );
    expect(result?.fieldErrors?.code).toBeDefined();
    expect(writes).toEqual([]);
  });

  it("updateBranch writes and goes back to the list", async () => {
    const writes = fakeSupabase("owner");
    await expect(updateBranch(undefined, form(validEdit))).rejects.toThrow(
      "REDIRECT:/admin/branches",
    );
    expect(writes).toEqual(["update:branches"]);
  });

  it("setBranchActive updates the branch", async () => {
    const writes = fakeSupabase("owner");
    await setBranchActive(form(toggle));
    expect(writes).toEqual(["update:branches"]);
  });
});
