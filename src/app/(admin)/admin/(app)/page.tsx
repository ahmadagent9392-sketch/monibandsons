import { requireStaff } from "@/lib/auth/staff";

// Placeholder dashboard. Role-filtered navigation arrives in task 7.
export default async function AdminHome() {
  const staff = await requireStaff();

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-16">
      <h1 className="text-2xl font-semibold">Staff area</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">
        Signed in as {staff.fullName} ({staff.role}).
      </p>
    </main>
  );
}
