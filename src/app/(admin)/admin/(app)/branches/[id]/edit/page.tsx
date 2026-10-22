import { notFound } from "next/navigation";
import { z } from "zod";
import { requireSection } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { updateBranch } from "../../actions";
import { BranchForm } from "../../branch-form";
import { PageHeader } from "@/components/admin/page-header";

export default async function EditBranchPage({
  params,
}: PageProps<"/admin/branches/[id]/edit">) {
  await requireSection("branches");

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const supabase = await createClient();
  const { data: branch } = await supabase
    .from("branches")
    .select("id, name, code, kind, address, phone")
    .eq("id", id)
    .maybeSingle();
  if (!branch) notFound();

  return (
    <main className="mx-auto w-full max-w-4xl p-4 lg:p-8">
      <PageHeader
        title="Edit branch"
      />
      <div className="rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
      <BranchForm action={updateBranch} submitLabel="Save changes" branch={branch} />
      </div>
    </main>
  );
}
