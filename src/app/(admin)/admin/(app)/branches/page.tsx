import { requireSection } from "@/lib/auth/staff";

// Placeholder: the branch list and forms arrive in the next task.
export default async function BranchesPage() {
  await requireSection("branches");

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-16">
      <h1 className="text-2xl font-semibold">Branches</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">Coming soon.</p>
    </main>
  );
}
