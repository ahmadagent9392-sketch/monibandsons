import { requireSection } from "@/lib/auth/staff";

export default async function OrdersPage() {
  await requireSection("orders");

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-16">
      <h1 className="text-2xl font-semibold">Online orders</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">Coming soon.</p>
    </main>
  );
}
