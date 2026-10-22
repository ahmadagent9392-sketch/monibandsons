import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { setCategoryActive } from "./actions";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable } from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";
import { Badge } from "@/components/admin/status-badge";

export default async function CategoriesPage() {
  await requireSection("categories");

  // Session client: RLS decides what is returned.
  const supabase = await createClient();
  const { data: categories, error } = await supabase
    .from("categories")
    .select("id, name, is_active")
    .order("name");

  return (
    <main className="mx-auto w-full max-w-6xl p-4 lg:p-8">
      <PageHeader
        title="Categories"
        actions={
          <>
            <Link href="/admin/categories/new" className={buttonVariants()}>
              Add category
            </Link>
          </>
        }
      />

      {error && (
        <p role="alert" className="text-sm text-destructive">
          Could not load categories.
        </p>
      )}

      {categories && categories.length === 0 && (
        <EmptyState title="No categories yet." />
      )}

      {categories && categories.length > 0 && (
        <DataTable>
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Status</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {categories.map((c) => (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  <td>
<Badge tone={c.is_active ? "success" : "neutral"}>{c.is_active ? "Active" : "Deactivated"}</Badge>
</td>
                  <td className="flex gap-2">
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
        </DataTable>
      )}
    </main>
  );
}
