import { requireSection } from "@/lib/auth/staff";
import { createBranch } from "../actions";
import { BranchForm } from "../branch-form";

export default async function NewBranchPage() {
  await requireSection("branches");

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-10">
      <h1 className="mb-6 text-2xl font-semibold">Add branch</h1>
      <BranchForm action={createBranch} submitLabel="Create branch" />
    </main>
  );
}
