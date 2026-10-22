import { notFound } from "next/navigation";
import { z } from "zod";
import { requireSection } from "@/lib/auth/staff";
import type { StaffRoleValue } from "@/lib/staff/schema";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { updateStaff } from "../../actions";
import { StaffForm } from "../../staff-form";
import { PageHeader } from "@/components/admin/page-header";

export default async function EditStaffPage({ params }: PageProps<"/admin/staff/[id]/edit">) {
  const me = await requireSection("staff");

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const supabase = await createClient();
  const [profile, links, branches] = await Promise.all([
    supabase.from("staff_profiles").select("user_id, full_name, role").eq("user_id", id).maybeSingle(),
    supabase.from("staff_branches").select("branch_id").eq("user_id", id),
    supabase.from("branches").select("id, name, kind, is_active").order("name"),
  ]);
  if (!profile.data) notFound();

  const { data: authUser } = await createAdminClient().auth.admin.getUserById(id);

  return (
    <main className="mx-auto w-full max-w-4xl p-4 lg:p-8">
      <PageHeader
        title="Edit staff member"
      />
      <div className="rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
      <StaffForm
        action={updateStaff}
        submitLabel="Save changes"
        branches={branches.data ?? []}
        isSelf={id === me.userId}
        staff={{
          userId: profile.data.user_id,
          fullName: profile.data.full_name,
          email: authUser?.user?.email ?? "",
          role: profile.data.role as StaffRoleValue,
          branchIds: (links.data ?? []).map((l) => l.branch_id),
        }}
      />
      </div>
    </main>
  );
}
