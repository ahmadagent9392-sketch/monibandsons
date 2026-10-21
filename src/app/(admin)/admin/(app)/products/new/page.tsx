import { requireSection } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { createProduct } from "../actions";
import { ProductForm } from "../product-form";
import { PageHeader } from "@/components/admin/page-header";

export default async function NewProductPage() {
  await requireSection("products");

  // New products can only go into active categories.
  const supabase = await createClient();
  const { data: categories } = await supabase
    .from("categories")
    .select("id, name")
    .eq("is_active", true)
    .order("name");

  return (
    <main className="mx-auto w-full max-w-4xl p-4 lg:p-8">
      <PageHeader
        title="Add product"
        description={
          <>You can add an image after saving, from the product&apos;s Edit page.</>
        }
      />
      <div className="rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
      <ProductForm
        action={createProduct}
        submitLabel="Create product"
        categories={categories ?? []}
      />
      </div>
    </main>
  );
}
