import { requireRole } from "@/lib/auth/staff";
import { listUserBranches } from "@/lib/stock/branches";
import { resolveBranch } from "@/lib/stock/view";
import { createClient } from "@/lib/supabase/server";
import { adjustStock } from "../actions";
import { AdjustForm } from "./adjust-form";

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
    <main className="mx-auto w-full max-w-4xl px-4 py-10">
      <h1 className="mb-1 text-2xl font-semibold">Adjust stock</h1>
      <p className="mb-6 text-sm text-zinc-600 dark:text-zinc-400">
        Use a negative number to remove stock and a positive one to add it. A reason is required
        and the change is recorded in the audit log. Stock cannot go below zero.
      </p>
      {defaultBranchId ? (
        <AdjustForm
          action={adjustStock}
          branches={branches}
          products={products ?? []}
          defaultBranchId={defaultBranchId}
        />
      ) : (
        <p className="text-zinc-600 dark:text-zinc-400">
          You are not linked to a branch yet. Ask the owner to assign one.
        </p>
      )}
    </main>
  );
}
