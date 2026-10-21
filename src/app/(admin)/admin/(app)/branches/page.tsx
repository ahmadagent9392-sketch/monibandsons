import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { setBranchActive } from "./actions";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable } from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";
import { Badge } from "@/components/admin/status-badge";

export default async function BranchesPage() {
  await requireSection("branches");

  // Session client: RLS decides what is returned.
  const supabase = await createClient();
  const { data: branches, error } = await supabase
    .from("branches")
    .select("id, name, code, kind, address, phone, is_active")
    .order("name");

  return (
    <main className="mx-auto w-full max-w-6xl p-4 lg:p-8">
      <PageHeader
        title="Branches"
        actions={
          <>
            <Link href="/admin/branches/new" className={buttonVariants()}>
              Add branch
            </Link>
          </>
        }
      />

      {error && (
        <p role="alert" className="text-sm text-destructive">
          Could not load branches.
        </p>
      )}

      {branches && branches.length === 0 && (
        <EmptyState title="No branches yet." />
      )}

      {branches && branches.length > 0 && (
        <DataTable>
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Code</th>
                <th>Type</th>
                <th>Phone</th>
                <th>Status</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {branches.map((b) => (
                <tr key={b.id}>
                  <td>{b.name}</td>
                  <td className="font-mono">{b.code}</td>
                  <td className="capitalize">{b.kind}</td>
                  <td>{b.phone ?? "—"}</td>
                  <td>
<Badge tone={b.is_active ? "success" : "neutral"}>{b.is_active ? "Active" : "Deactivated"}</Badge>
</td>
                  <td className="flex gap-2">
                    <Link
                      href={`/admin/branches/${b.id}/edit`}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      Edit
                    </Link>
                    <form action={setBranchActive}>
                      <input type="hidden" name="id" value={b.id} />
                      <input type="hidden" name="active" value={b.is_active ? "false" : "true"} />
                      <Button type="submit" variant="outline" size="sm">
                        {b.is_active ? "Deactivate" : "Reactivate"}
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
