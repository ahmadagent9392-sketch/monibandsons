import { beforeEach, describe, expect, it, vi } from "vitest";

// The REAL requireRole() runs here; only its inputs (session, DB, Next
// navigation) are faked, so these tests prove a non-owner is rejected BEFORE
// the database function is called.
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { setInquiryHandled } from "./actions";

const ID = "6f1f8b6e-6c5c-4d1c-9a4e-2b1f3c4d5e6f";

/** Fake session client: signed in as `role` (null = signed in without a staff profile). */
function fakeSupabase(role: string | null, rpcError?: { code: string; message: string }) {
  const calls: { fn: string; args: unknown }[] = [];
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
      return { data: null, error: rpcError ?? null };
    },
  };
  vi.mocked(createClient).mockResolvedValue(client as never);
  return calls;
}

function form(values: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
}

beforeEach(() => vi.clearAllMocks());

describe.each(["branch_manager", "cashier", "online_staff"])("as %s", (role) => {
  it("is rejected and calls nothing", async () => {
    const calls = fakeSupabase(role);
    await expect(setInquiryHandled(form({ id: ID, handled: "true" }))).rejects.toThrow(
      "REDIRECT:/admin/not-allowed",
    );
    expect(calls).toEqual([]);
  });
});

describe("signed in without an active staff profile", () => {
  it("is rejected and calls nothing", async () => {
    const calls = fakeSupabase(null);
    await expect(setInquiryHandled(form({ id: ID, handled: "true" }))).rejects.toThrow(
      "REDIRECT:/admin/login?reason=no-access",
    );
    expect(calls).toEqual([]);
  });
});

describe("as owner", () => {
  it("marks an inquiry handled and refreshes the list", async () => {
    const calls = fakeSupabase("owner");
    await setInquiryHandled(form({ id: ID, handled: "true" }));
    expect(calls).toEqual([
      { fn: "set_inquiry_handled", args: { p_id: ID, p_handled: true } },
    ]);
    expect(revalidatePath).toHaveBeenCalledWith("/admin/inquiries");
  });

  it("marks an inquiry new again", async () => {
    const calls = fakeSupabase("owner");
    await setInquiryHandled(form({ id: ID, handled: "false" }));
    expect(calls[0].args).toEqual({ p_id: ID, p_handled: false });
  });

  it("rejects invalid input and calls nothing", async () => {
    const calls = fakeSupabase("owner");
    await expect(setInquiryHandled(form({ id: "nope", handled: "true" }))).rejects.toThrow(
      "Invalid request.",
    );
    await expect(setInquiryHandled(form({ id: ID, handled: "maybe" }))).rejects.toThrow(
      "Invalid request.",
    );
    expect(calls).toEqual([]);
  });

  it("throws a plain message when the database refuses", async () => {
    fakeSupabase("owner", { code: "42501", message: "secret internal detail" });
    const error = await setInquiryHandled(form({ id: ID, handled: "true" })).catch((e) => e);
    expect(error.message).toBe("Could not update the inquiry.");
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
