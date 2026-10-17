import { notFound } from "next/navigation";
import { z } from "zod";
import { requireSection } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { updateBranch } from "../../actions";
import { BranchForm } from "../../branch-form";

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
    <main className="mx-auto w-full max-w-4xl px-4 py-10">
      <h1 className="mb-6 text-2xl font-semibold">Edit branch</h1>
      <BranchForm action={updateBranch} submitLabel="Save changes" branch={branch} />
    </main>
  );
}
