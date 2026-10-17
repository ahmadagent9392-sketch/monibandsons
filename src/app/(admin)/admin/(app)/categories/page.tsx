import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { setCategoryActive } from "./actions";

export default async function CategoriesPage() {
  await requireSection("categories");

  // Session client: RLS decides what is returned.
  const supabase = await createClient();
  const { data: categories, error } = await supabase
    .from("categories")
    .select("id, name, is_active")
    .order("name");

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-10">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Categories</h1>
        <Link href="/admin/categories/new" className={buttonVariants()}>
          Add category
        </Link>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-600">
          Could not load categories.
        </p>
      )}

      {categories && categories.length === 0 && (
        <p className="text-zinc-600 dark:text-zinc-400">No categories yet.</p>
      )}

      {categories && categories.length > 0 && (
        <table className="w-full text-left text-sm">
          <thead className="border-b text-zinc-500">
            <tr>
              <th className="py-2 pr-4 font-medium">Name</th>
              <th className="py-2 pr-4 font-medium">Status</th>
              <th className="py-2 font-medium">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {categories.map((c) => (
              <tr key={c.id} className="border-b">
                <td className="py-2 pr-4">{c.name}</td>
                <td className="py-2 pr-4">{c.is_active ? "Active" : "Deactivated"}</td>
                <td className="flex gap-2 py-2">
                  <Link
                    href={`/admin/categories/${c.id}/edit`}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    Edit
                  </Link>
                  <form action={setCategoryActive}>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="active" value={c.is_active ? "false" : "true"} />
                    <Button type="submit" variant="outline" size="sm">
                      {c.is_active ? "Deactivate" : "Reactivate"}
                    </Button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
