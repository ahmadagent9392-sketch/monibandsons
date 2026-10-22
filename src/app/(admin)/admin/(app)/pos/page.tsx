import { canGiveDiscount } from "@/lib/auth/permissions";
import { requireSection } from "@/lib/auth/staff";
import { listUserShops } from "@/lib/sales/branches";
import { resolveBranch } from "@/lib/stock/view";
import { createClient } from "@/lib/supabase/server";
import { createSale } from "./actions";
import { PosForm } from "./pos-form";
import { PageHeader } from "@/components/admin/page-header";

export default async function PosPage({ searchParams }: PageProps<"/admin/pos">) {
  const staff = await requireSection("pos");
  const params = await searchParams;

  // Session client: RLS limits products and stock to what this user may see.
  const supabase = await createClient();
  const shops = await listUserShops(supabase, staff);
  const defaultBranchId = resolveBranch(
    params.branch,
    shops.map((b) => b.id),
  );

  if (!defaultBranchId) {
    return (
      <main className="mx-auto w-full max-w-6xl p-4 lg:p-8">
        <PageHeader title="POS billing" description={<>You are not linked to a shop yet. Ask the owner to assign one.</>} />
      </main>
    );
  }

  const [{ data: products, error: productError }, { data: stock }] = await Promise.all([
    supabase
      .from("products")
      .select("id, name, unit, retail_price_paisa")
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("stock_on_hand")
      .select("branch_id, product_id, on_hand")
      .in(
        "branch_id",
        shops.map((b) => b.id),
      ),
  ]);

  const onHand: Record<string, Record<string, string>> = {};
  for (const s of stock ?? []) {
    (onHand[s.branch_id] ??= {})[s.product_id] = String(s.on_hand);
  }

  return (
    <main className="mx-auto w-full max-w-6xl p-4 lg:p-8">
      <PageHeader
        title="POS billing"
        description="Add products, take the cash and complete the sale. Prices come from the product list."
      />
      {productError ? (
        <p role="alert" className="text-sm text-destructive">
          Could not load products.
        </p>
      ) : (
        <PosForm
          action={createSale}
          branches={shops}
          products={(products ?? []).map((p) => ({
            id: p.id,
            name: p.name,
            unit: p.unit,
            pricePaisa: p.retail_price_paisa,
          }))}
          onHand={onHand}
          canDiscount={canGiveDiscount(staff.role)}
          defaultBranchId={defaultBranchId}
        />
      )}
    </main>
  );
}
