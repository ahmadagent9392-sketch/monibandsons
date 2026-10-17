import type { SupabaseClient } from "@supabase/supabase-js";
import type { CurrentStaff } from "@/lib/auth/staff";

/**
 * Active branches the signed-in user may work with: the owner sees all, everyone
 * else only the branches they are linked to. Runs under the user's session; the
 * database enforces the same limit on every stock query.
 */
export async function listUserBranches(
  supabase: SupabaseClient,
  staff: Pick<CurrentStaff, "role" | "branchIds">,
): Promise<{ id: string; name: string }[]> {
  const { data } = await supabase
    .from("branches")
    .select("id, name")
    .eq("is_active", true)
    .order("name");
  return (data ?? []).filter((b) => staff.role === "owner" || staff.branchIds.includes(b.id));
}
