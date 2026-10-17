import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { StaffProfile } from "@/db/schema";

export type CurrentStaff = Pick<StaffProfile, "userId" | "fullName" | "role"> & {
  email: string | undefined;
  branchIds: string[];
};

type SessionState =
  | { kind: "anonymous" }
  | { kind: "no-access" } // logged in, but no active staff profile
  | { kind: "staff"; staff: CurrentStaff };

// One lookup per request. Runs under the user's session, so RLS decides what
// is visible: a deactivated user or one without a profile gets no row.
const loadSession = cache(async (): Promise<SessionState> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return { kind: "anonymous" };

  const { data: profile } = await supabase
    .from("staff_profiles")
    .select("user_id, full_name, role")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (!profile) return { kind: "no-access" };

  const { data: links } = await supabase
    .from("staff_branches")
    .select("branch_id")
    .eq("user_id", data.user.id);

  return {
    kind: "staff",
    staff: {
      userId: profile.user_id,
      fullName: profile.full_name,
      role: profile.role,
      email: data.user.email,
      branchIds: (links ?? []).map((l) => l.branch_id),
    },
  };
});

export async function getCurrentStaff(): Promise<CurrentStaff | null> {
  const state = await loadSession();
  return state.kind === "staff" ? state.staff : null;
}

/**
 * Call at the top of every staff page and server action, not only in a layout:
 * layouts do not re-render on navigation. Redirects when there is no active
 * staff session.
 */
export async function requireStaff(): Promise<CurrentStaff> {
  const state = await loadSession();
  if (state.kind === "staff") return state.staff;
  redirect(
    state.kind === "no-access" ? "/admin/login?reason=no-access" : "/admin/login",
  );
}
