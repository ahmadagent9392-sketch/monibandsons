import { requireSection } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { createProduct } from "../actions";
import { ProductForm } from "../product-form";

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
    <main className="mx-auto w-full max-w-4xl px-4 py-10">
      <h1 className="mb-1 text-2xl font-semibold">Add product</h1>
      <p className="mb-6 text-sm text-zinc-600 dark:text-zinc-400">
        You can add an image after saving, from the product&apos;s Edit page.
      </p>
      <ProductForm
        action={createProduct}
        submitLabel="Create product"
        categories={categories ?? []}
      />
    </main>
  );
}
