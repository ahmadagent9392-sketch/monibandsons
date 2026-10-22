import { requireRole } from "@/lib/auth/staff";
import { listUserBranches } from "@/lib/stock/branches";
import { resolveBranch } from "@/lib/stock/view";
import { createClient } from "@/lib/supabase/server";
import { receiveStock } from "../actions";
import { ReceiveForm } from "./receive-form";
import { PageHeader } from "@/components/admin/page-header";
import { EmptyState } from "@/components/admin/empty-state";

export default async function ReceiveStockPage({
  searchParams,
}: PageProps<"/admin/stock/receive">) {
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
        title="Receive stock"
        description={
          <>Record a delivery. Every product you add is saved together, or none are.</>
        }
      />
      <div className="rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
      {defaultBranchId ? (
        <ReceiveForm
          action={receiveStock}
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
