import { requireSection } from "@/lib/auth/staff";
import { createCategory } from "../actions";
import { CategoryForm } from "../category-form";
import { PageHeader } from "@/components/admin/page-header";

export default async function NewCategoryPage() {
  await requireSection("categories");

  return (
    <main className="mx-auto w-full max-w-4xl p-4 lg:p-8">
      <PageHeader
        title="Add category"
      />
      <div className="rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
      <CategoryForm action={createCategory} submitLabel="Create category" />
      </div>
    </main>
  );
}
