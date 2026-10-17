import Link from "next/link";
import { requireStaff } from "@/lib/auth/staff";

export default async function NotAllowedPage() {
  await requireStaff();

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-16">
      <h1 className="text-2xl font-semibold">Not allowed</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">
        Your role does not have access to that page.
      </p>
      <Link href="/admin" className="mt-4 inline-block text-sm underline">
        Back to the dashboard
      </Link>
    </main>
  );
}
