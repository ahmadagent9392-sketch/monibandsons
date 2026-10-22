import { requireSection } from "@/lib/auth/staff";
import { createBranch } from "../actions";
import { BranchForm } from "../branch-form";
import { PageHeader } from "@/components/admin/page-header";

export default async function NewBranchPage() {
  await requireSection("branches");

  return (
    <main className="mx-auto w-full max-w-4xl p-4 lg:p-8">
      <PageHeader
        title="Add branch"
      />
      <div className="rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
      <BranchForm action={createBranch} submitLabel="Create branch" />
      </div>
    </main>
  );
}
