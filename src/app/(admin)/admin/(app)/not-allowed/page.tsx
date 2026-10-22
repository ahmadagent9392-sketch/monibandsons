import Link from "next/link";
import { requireStaff } from "@/lib/auth/staff";

export default async function NotAllowedPage() {
  await requireStaff();

  return (
    <main className="mx-auto w-full max-w-md p-8 py-16 text-center">
      <h1 className="text-2xl font-semibold">Not allowed</h1>
      <p className="mt-2 text-muted-foreground">
        Your role does not have access to that page.
      </p>
      <Link href="/admin" className="mt-6 inline-block text-sm font-medium text-primary hover:underline">
        Back to the dashboard
      </Link>
    </main>
  );
}
