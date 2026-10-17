import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { ROLE_LABELS, type StaffRoleValue } from "@/lib/staff/schema";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { setStaffActive } from "./actions";

export default async function StaffPage() {
  const me = await requireSection("staff");

  // Profiles, links and branches come through the session client (RLS applies).
  const supabase = await createClient();
  const [profiles, links, branches] = await Promise.all([
    supabase.from("staff_profiles").select("user_id, full_name, role, is_active").order("full_name"),
    supabase.from("staff_branches").select("user_id, branch_id"),
    supabase.from("branches").select("id, name"),
  ]);

  // Emails live in Auth, which the session cannot read. The owner has just been
  // verified by requireSection, so the admin client is used for this one lookup.
  const { data: authData } = await createAdminClient().auth.admin.listUsers({ perPage: 200 });
  const emailById = new Map((authData?.users ?? []).map((u) => [u.id, u.email ?? ""]));
  const branchName = new Map((branches.data ?? []).map((b) => [b.id, b.name]));
  const branchesOf = (userId: string) =>
    (links.data ?? [])
      .filter((l) => l.user_id === userId)
      .map((l) => branchName.get(l.branch_id) ?? "?");

  const rows = profiles.data ?? [];

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Staff</h1>
        <Link href="/admin/staff/new" className={buttonVariants()}>
          Add staff member
        </Link>
      </div>

      {profiles.error && (
        <p role="alert" className="text-sm text-red-600">
          Could not load staff.
        </p>
      )}

      {rows.length > 0 && (
        <table className="w-full text-left text-sm">
          <thead className="border-b text-zinc-500">
            <tr>
              <th className="py-2 pr-4 font-medium">Name</th>
              <th className="py-2 pr-4 font-medium">Email</th>
              <th className="py-2 pr-4 font-medium">Role</th>
              <th className="py-2 pr-4 font-medium">Branches</th>
              <th className="py-2 pr-4 font-medium">Status</th>
              <th className="py-2 font-medium">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const isSelf = p.user_id === me.userId;
              const names = branchesOf(p.user_id);
              return (
                <tr key={p.user_id} className="border-b">
                  <td className="py-2 pr-4">
                    {p.full_name}
                    {isSelf && <span className="text-zinc-500"> (you)</span>}
                  </td>
                  <td className="py-2 pr-4">{emailById.get(p.user_id) ?? "—"}</td>
                  <td className="py-2 pr-4">{ROLE_LABELS[p.role as StaffRoleValue]}</td>
                  <td className="py-2 pr-4">
                    {p.role === "owner" ? "All" : names.length > 0 ? names.join(", ") : "—"}
                  </td>
                  <td className="py-2 pr-4">{p.is_active ? "Active" : "Deactivated"}</td>
                  <td className="flex gap-2 py-2">
                    <Link
                      href={`/admin/staff/${p.user_id}/edit`}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      Edit
                    </Link>
                    {!isSelf && (
                      <form action={setStaffActive}>
                        <input type="hidden" name="userId" value={p.user_id} />
                        <input type="hidden" name="active" value={p.is_active ? "false" : "true"} />
                        <Button type="submit" variant="outline" size="sm">
                          {p.is_active ? "Deactivate" : "Reactivate"}
                        </Button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </main>
  );
}
