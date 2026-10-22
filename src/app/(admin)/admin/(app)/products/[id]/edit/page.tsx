import { notFound } from "next/navigation";
import { z } from "zod";
import { requireSection } from "@/lib/auth/staff";
import { productImageUrl } from "@/lib/catalog/images";
import { getPublicEnv } from "@/lib/env";
import { paisaToRupeesInput } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { updateProduct } from "../../actions";
import { ProductForm } from "../../product-form";
import { ProductImage } from "../../product-image";
import { PageHeader } from "@/components/admin/page-header";

export default async function EditProductPage({
  params,
}: PageProps<"/admin/products/[id]/edit">) {
  await requireSection("products");

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const supabase = await createClient();
  const { data: product } = await supabase
    .from("products")
    .select("id, name, category_id, description, unit, retail_price_paisa, image_path")
    .eq("id", id)
    .maybeSingle();
  if (!product) notFound();

  // Active categories, plus the product's current one even if it was deactivated.
  const { data: categories } = await supabase
    .from("categories")
    .select("id, name")
    .or(`is_active.eq.true,id.eq.${product.category_id}`)
    .order("name");

  return (
    <main className="mx-auto w-full max-w-4xl p-4 lg:p-8">
      <PageHeader
        title="Edit product"
      />
      <div className="rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
      <ProductForm
        action={updateProduct}
        submitLabel="Save changes"
        categories={categories ?? []}
        product={{
          id: product.id,
          name: product.name,
          categoryId: product.category_id,
          description: product.description,
          unit: product.unit,
          priceInRupees: paisaToRupeesInput(product.retail_price_paisa),
        }}
      />
      <ProductImage
        productId={product.id}
        imagePath={product.image_path}
        imageUrl={
          product.image_path
            ? productImageUrl(getPublicEnv().NEXT_PUBLIC_SUPABASE_URL, product.image_path)
            : null
        }
      />
      </div>
    </main>
  );
}
