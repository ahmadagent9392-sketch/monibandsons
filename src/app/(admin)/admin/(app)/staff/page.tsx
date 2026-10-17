import { requireSection } from "@/lib/auth/staff";

// Placeholder: the staff list and forms arrive in a later task.
export default async function StaffPage() {
  await requireSection("staff");

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-16">
      <h1 className="text-2xl font-semibold">Staff</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">Coming soon.</p>
    </main>
  );
}
