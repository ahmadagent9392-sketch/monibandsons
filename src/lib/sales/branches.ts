import type { SupabaseClient } from "@supabase/supabase-js";
import type { CurrentStaff } from "@/lib/auth/staff";

/**
 * Active shops the signed-in user may sell at (004 D7: godowns cannot sell).
 * The owner sees all shops, everyone else only the ones they are linked to. Runs
 * under the user's session; create_invoice enforces the same rules again.
 */
export async function listUserShops(
  supabase: SupabaseClient,
  staff: Pick<CurrentStaff, "role" | "branchIds">,
): Promise<{ id: string; name: string }[]> {
  const { data } = await supabase
    .from("branches")
    .select("id, name")
    .eq("is_active", true)
    .eq("kind", "shop")
    .order("name");
  return (data ?? []).filter((b) => staff.role === "owner" || staff.branchIds.includes(b.id));
}
