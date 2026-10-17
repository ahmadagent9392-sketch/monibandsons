import { notFound } from "next/navigation";
import { z } from "zod";
import { requireSection } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { updateCategory } from "../../actions";
import { CategoryForm } from "../../category-form";

export default async function EditCategoryPage({
  params,
}: PageProps<"/admin/categories/[id]/edit">) {
  await requireSection("categories");

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const supabase = await createClient();
  const { data: category } = await supabase
    .from("categories")
    .select("id, name")
    .eq("id", id)
    .maybeSingle();
  if (!category) notFound();

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-10">
      <h1 className="mb-6 text-2xl font-semibold">Edit category</h1>
      <CategoryForm action={updateCategory} submitLabel="Save changes" category={category} />
    </main>
  );
}
