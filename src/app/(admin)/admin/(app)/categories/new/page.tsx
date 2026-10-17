import { requireSection } from "@/lib/auth/staff";
import { createCategory } from "../actions";
import { CategoryForm } from "../category-form";

export default async function NewCategoryPage() {
  await requireSection("categories");

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-10">
      <h1 className="mb-6 text-2xl font-semibold">Add category</h1>
      <CategoryForm action={createCategory} submitLabel="Create category" />
    </main>
  );
}
