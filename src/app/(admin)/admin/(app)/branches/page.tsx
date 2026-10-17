import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { setBranchActive } from "./actions";

export default async function BranchesPage() {
  await requireSection("branches");

  // Session client: RLS decides what is returned.
  const supabase = await createClient();
  const { data: branches, error } = await supabase
    .from("branches")
    .select("id, name, code, kind, address, phone, is_active")
    .order("name");

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-10">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Branches</h1>
        <Link href="/admin/branches/new" className={buttonVariants()}>
          Add branch
        </Link>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-600">
          Could not load branches.
        </p>
      )}

      {branches && branches.length === 0 && (
        <p className="text-zinc-600 dark:text-zinc-400">No branches yet.</p>
      )}

      {branches && branches.length > 0 && (
        <table className="w-full text-left text-sm">
          <thead className="border-b text-zinc-500">
            <tr>
              <th className="py-2 pr-4 font-medium">Name</th>
              <th className="py-2 pr-4 font-medium">Code</th>
              <th className="py-2 pr-4 font-medium">Type</th>
              <th className="py-2 pr-4 font-medium">Phone</th>
              <th className="py-2 pr-4 font-medium">Status</th>
              <th className="py-2 font-medium">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {branches.map((b) => (
              <tr key={b.id} className="border-b">
                <td className="py-2 pr-4">{b.name}</td>
                <td className="py-2 pr-4 font-mono">{b.code}</td>
                <td className="py-2 pr-4 capitalize">{b.kind}</td>
                <td className="py-2 pr-4">{b.phone ?? "—"}</td>
                <td className="py-2 pr-4">{b.is_active ? "Active" : "Deactivated"}</td>
                <td className="flex gap-2 py-2">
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
      )}
    </main>
  );
}
