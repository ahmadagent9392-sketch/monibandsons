import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { ROLE_LABELS, type StaffRoleValue } from "@/lib/staff/schema";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { setStaffActive } from "./actions";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable } from "@/components/admin/data-table";
import { Badge } from "@/components/admin/status-badge";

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
    <main className="mx-auto w-full max-w-6xl p-4 lg:p-8">
      <PageHeader
        title="Staff"
        actions={
          <>
            <Link href="/admin/staff/new" className={buttonVariants()}>
              Add staff member
            </Link>
          </>
        }
      />

      {profiles.error && (
        <p role="alert" className="text-sm text-destructive">
          Could not load staff.
        </p>
      )}

      {rows.length > 0 && (
        <DataTable>
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Branches</th>
                <th>Status</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const isSelf = p.user_id === me.userId;
                const names = branchesOf(p.user_id);
                return (
                  <tr key={p.user_id}>
                    <td>
                      {p.full_name}
                      {isSelf && <span className="text-muted-foreground"> (you)</span>}
                    </td>
                    <td>{emailById.get(p.user_id) ?? "—"}</td>
                    <td>{ROLE_LABELS[p.role as StaffRoleValue]}</td>
                    <td>
                      {p.role === "owner" ? "All" : names.length > 0 ? names.join(", ") : "—"}
                    </td>
                    <td>
<Badge tone={p.is_active ? "success" : "neutral"}>{p.is_active ? "Active" : "Deactivated"}</Badge>
</td>
                    <td className="flex gap-2">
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
        </DataTable>
      )}
    </main>
  );
}
