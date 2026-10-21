import { requireRole } from "@/lib/auth/staff";
import { listUserBranches } from "@/lib/stock/branches";
import { resolveBranch } from "@/lib/stock/view";
import { createClient } from "@/lib/supabase/server";
import { adjustStock } from "../actions";
import { AdjustForm } from "./adjust-form";
import { PageHeader } from "@/components/admin/page-header";
import { EmptyState } from "@/components/admin/empty-state";

export default async function AdjustStockPage({
  searchParams,
}: PageProps<"/admin/stock/adjust">) {
  const staff = await requireRole("owner", "branch_manager");
  const params = await searchParams;

  const supabase = await createClient();
  const [branches, { data: products }] = await Promise.all([
    listUserBranches(supabase, staff),
    supabase.from("products").select("id, name, unit").eq("is_active", true).order("name"),
  ]);
  const defaultBranchId = resolveBranch(
    params.branch,
    branches.map((b) => b.id),
  );

  return (
    <main className="mx-auto w-full max-w-4xl p-4 lg:p-8">
      <PageHeader
        title="Adjust stock"
        description={
          <>
            Use a negative number to remove stock and a positive one to add it. A reason is required and the change is recorded in the audit log. Stock cannot go below zero.
          </>
        }
      />
      <div className="rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
      {defaultBranchId ? (
        <AdjustForm
          action={adjustStock}
          branches={branches}
          products={products ?? []}
          defaultBranchId={defaultBranchId}
        />
      ) : (
        <EmptyState title="You are not linked to a branch yet. Ask the owner to assign one." />
      )}
      </div>
    </main>
  );
}
