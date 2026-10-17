import { beforeEach, describe, expect, it, vi } from "vitest";

// The REAL requireRole() runs here; only its inputs (session, DB, Auth admin,
// Next navigation) are faked. So these tests prove non-owners are rejected
// BEFORE any account is created, changed, banned or deleted.
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { createStaff, setStaffActive, updateStaff } from "./actions";

const SELF = "8b3b0d80-8e7e-4f3e-9c60-4d3b5e6f7081"; // the signed-in caller
const OTHER = "6f1f8b6e-6c5c-4d1c-9a4e-2b1f3c4d5e6f";
const NEW_USER = "7a2a9c7f-7d6d-4e2d-8b5f-3c2a4d5e6f70";
const BRANCH = "9c4c1e91-9f8f-4a4f-8d71-5e4c6f708192";

type Opts = {
  role: string | null; // null = signed in without a staff profile
  rpcError?: boolean;
  targetExists?: boolean;
  createUserError?: { code: string };
  deleteUserFails?: boolean;
};

/** Installs fakes; returns the ordered log of every side-effecting call. */
function setup(opts: Opts) {
  const calls: string[] = [];
  const rpcArgs: unknown[] = [];
  const profile = opts.role ? { user_id: SELF, full_name: "Tester", role: opts.role } : null;

  const session = {
    auth: {
      getUser: async () => ({ data: { user: { id: SELF, email: "t@example.com" } }, error: null }),
    },
    from: (table: string) => ({
      select: () => ({
        eq: (_col: string, value: string) =>
          table === "staff_profiles"
            ? {
                maybeSingle: async () => ({
                  data: value === SELF ? profile : opts.targetExists === false ? null : { user_id: value },
                  error: null,
                }),
              }
            : Promise.resolve({ data: [], error: null }),
      }),
      update: () => {
        calls.push(`update:${table}`);
        return { eq: () => ({ select: async () => ({ data: [{ user_id: OTHER }], error: null }) }) };
      },
    }),
    rpc: async (name: string, args: unknown) => {
      calls.push(`rpc:${name}`);
      rpcArgs.push(args);
      return { error: opts.rpcError ? { message: "boom" } : null };
    },
  };

  const admin = {
    auth: {
      admin: {
        createUser: vi.fn(async () => {
          calls.push("admin:createUser");
          return opts.createUserError
            ? { data: { user: null }, error: opts.createUserError }
            : { data: { user: { id: NEW_USER } }, error: null };
        }),
        deleteUser: vi.fn(async () => {
          calls.push("admin:deleteUser");
          return { error: opts.deleteUserFails ? { message: "nope" } : null };
        }),
        updateUserById: vi.fn(async (_id: string, attrs: { ban_duration: string }) => {
          calls.push(`admin:ban:${attrs.ban_duration}`);
          return { error: null };
        }),
      },
    },
  };

  vi.mocked(createClient).mockResolvedValue(session as never);
  vi.mocked(createAdminClient).mockReturnValue(admin as never);
  return { calls, rpcArgs, admin };
}

function form(values: Record<string, string | string[]>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) {
    for (const item of Array.isArray(v) ? v : [v]) fd.append(k, item);
  }
  return fd;
}

const newCashier = {
  email: "new@example.com",
  fullName: "New Cashier",
  password: "longenough",
  role: "cashier",
  branchIds: [BRANCH],
};
const editOther = { userId: OTHER, fullName: "Edited", role: "cashier", branchIds: [BRANCH] };

beforeEach(() => vi.clearAllMocks());

describe.each(["branch_manager", "cashier", "online_staff"])("as %s", (role) => {
  it("createStaff is rejected: no account created, nothing written", async () => {
    const { calls } = setup({ role });
    await expect(createStaff(undefined, form(newCashier))).rejects.toThrow(
      "REDIRECT:/admin/not-allowed",
    );
    expect(calls).toEqual([]);
  });

  it("updateStaff is rejected: nothing written", async () => {
    const { calls } = setup({ role });
    await expect(updateStaff(undefined, form(editOther))).rejects.toThrow(
      "REDIRECT:/admin/not-allowed",
    );
    expect(calls).toEqual([]);
  });

  it("setStaffActive is rejected: nothing banned or changed", async () => {
    const { calls } = setup({ role });
    await expect(setStaffActive(form({ userId: OTHER, active: "false" }))).rejects.toThrow(
      "REDIRECT:/admin/not-allowed",
    );
    expect(calls).toEqual([]);
  });
});

describe("signed in without an active staff profile", () => {
  it("every action is rejected and does nothing", async () => {
    const { calls } = setup({ role: null });
    const to = "REDIRECT:/admin/login?reason=no-access";
    await expect(createStaff(undefined, form(newCashier))).rejects.toThrow(to);
    await expect(updateStaff(undefined, form(editOther))).rejects.toThrow(to);
    await expect(setStaffActive(form({ userId: OTHER, active: "false" }))).rejects.toThrow(to);
    expect(calls).toEqual([]);
  });
});

describe("createStaff as owner", () => {
  it("creates the login, saves via the RPC, then returns to the list", async () => {
    const { calls, rpcArgs, admin } = setup({ role: "owner" });
    await expect(createStaff(undefined, form(newCashier))).rejects.toThrow("REDIRECT:/admin/staff");
    expect(calls).toEqual(["admin:createUser", "rpc:save_staff"]);
    expect(admin.auth.admin.createUser).toHaveBeenCalledWith({
      email: "new@example.com",
      password: "longenough",
      email_confirm: true,
    });
    expect(rpcArgs[0]).toEqual({
      p_user_id: NEW_USER,
      p_full_name: "New Cashier",
      p_role: "cashier",
      p_branch_ids: [BRANCH],
    });
  });

  it("D2 violation returns a field error and creates nothing", async () => {
    const { calls } = setup({ role: "owner" });
    const result = await createStaff(undefined, form({ ...newCashier, branchIds: [] }));
    expect(result?.fieldErrors?.branchIds).toBeDefined();
    expect(calls).toEqual([]);
  });

  it("duplicate email returns a field error and skips the RPC", async () => {
    const { calls } = setup({ role: "owner", createUserError: { code: "email_exists" } });
    const result = await createStaff(undefined, form(newCashier));
    expect(result?.fieldErrors?.email).toBeDefined();
    expect(calls).toEqual(["admin:createUser"]);
  });

  it("rolls the login back when the RPC fails", async () => {
    const { calls } = setup({ role: "owner", rpcError: true });
    const result = await createStaff(undefined, form(newCashier));
    expect(calls).toEqual(["admin:createUser", "rpc:save_staff", "admin:deleteUser"]);
    expect(result?.error).toMatch(/Nothing was created/);
  });

  it("tells the owner to clean up when the rollback itself fails", async () => {
    const { calls } = setup({ role: "owner", rpcError: true, deleteUserFails: true });
    const result = await createStaff(undefined, form(newCashier));
    expect(calls).toContain("admin:deleteUser");
    expect(result?.error).toMatch(/Supabase dashboard/);
  });
});

describe("updateStaff as owner", () => {
  it("saves another person via the RPC and returns to the list", async () => {
    const { calls } = setup({ role: "owner" });
    await expect(updateStaff(undefined, form(editOther))).rejects.toThrow("REDIRECT:/admin/staff");
    expect(calls).toEqual(["rpc:save_staff"]);
  });

  it("blocks an owner from changing their own role", async () => {
    const { calls } = setup({ role: "owner" });
    const result = await updateStaff(
      undefined,
      form({ userId: SELF, fullName: "Me", role: "cashier", branchIds: [BRANCH] }),
    );
    expect(result?.fieldErrors?.role).toBeDefined();
    expect(calls).toEqual([]);
  });

  it("lets an owner edit their own name while staying owner", async () => {
    const { calls } = setup({ role: "owner" });
    await expect(
      updateStaff(undefined, form({ userId: SELF, fullName: "Me Again", role: "owner" })),
    ).rejects.toThrow("REDIRECT:/admin/staff");
    expect(calls).toEqual(["rpc:save_staff"]);
  });

  it("reports a missing staff member without calling the RPC", async () => {
    const { calls } = setup({ role: "owner", targetExists: false });
    const result = await updateStaff(undefined, form(editOther));
    expect(result?.error).toBe("Staff member not found.");
    expect(calls).toEqual([]);
  });
});

describe("setStaffActive as owner", () => {
  it("deactivate: flag first, then ban", async () => {
    const { calls } = setup({ role: "owner" });
    await setStaffActive(form({ userId: OTHER, active: "false" }));
    expect(calls).toEqual(["update:staff_profiles", "admin:ban:876000h"]);
  });

  it("reactivate: lift the ban first, then flag", async () => {
    const { calls } = setup({ role: "owner" });
    await setStaffActive(form({ userId: OTHER, active: "true" }));
    expect(calls).toEqual(["admin:ban:none", "update:staff_profiles"]);
  });

  it("refuses to deactivate yourself", async () => {
    const { calls } = setup({ role: "owner" });
    await expect(setStaffActive(form({ userId: SELF, active: "false" }))).rejects.toThrow(
      "cannot deactivate yourself",
    );
    expect(calls).toEqual([]);
  });
});
