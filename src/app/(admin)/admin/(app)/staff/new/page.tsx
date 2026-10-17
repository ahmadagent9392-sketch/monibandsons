import { requireSection } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { createStaff } from "../actions";
import { StaffForm } from "../staff-form";

export default async function NewStaffPage() {
  await requireSection("staff");

  const supabase = await createClient();
  const { data: branches } = await supabase
    .from("branches")
    .select("id, name, kind, is_active")
    .order("name");

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10">
      <h1 className="mb-6 text-2xl font-semibold">Add staff member</h1>
      <StaffForm action={createStaff} submitLabel="Create staff member" branches={branches ?? []} />
    </main>
  );
}
