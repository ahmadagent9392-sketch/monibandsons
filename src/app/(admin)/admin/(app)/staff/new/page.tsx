import { requireSection } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { createStaff } from "../actions";
import { StaffForm } from "../staff-form";
import { PageHeader } from "@/components/admin/page-header";

export default async function NewStaffPage() {
  await requireSection("staff");

  const supabase = await createClient();
  const { data: branches } = await supabase
    .from("branches")
    .select("id, name, kind, is_active")
    .order("name");

  return (
    <main className="mx-auto w-full max-w-4xl p-4 lg:p-8">
      <PageHeader
        title="Add staff member"
      />
      <div className="rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
      <StaffForm action={createStaff} submitLabel="Create staff member" branches={branches ?? []} />
      </div>
    </main>
  );
}
