import Link from "next/link";
import { requireSection } from "@/lib/auth/staff";

// Reports index (005 D1: owner and branch_manager). Each report is a page with a
// filter and a Print button; the figures follow the user's branches through RLS.
const REPORTS = [
  {
    href: "/admin/reports/daily",
    title: "Daily sales",
    text: "Sales for each day in a date range, per shop or for all of them.",
  },
  {
    href: "/admin/reports/monthly",
    title: "Monthly sales",
    text: "Sales for each month of a year, per shop or for all of them.",
  },
  {
    href: "/admin/reports/branches",
    title: "Branch comparison",
    text: "Sales of every shop side by side over a date range.",
  },
  {
    href: "/admin/reports/stock",
    title: "Stock on hand",
    text: "Quantity of every product in each branch, with its minimum.",
  },
  {
    href: "/admin/reports/low-stock",
    title: "Low stock",
    text: "Products at or below their minimum, per branch.",
  },
];

export default async function ReportsPage() {
  await requireSection("reports");

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="mb-6 text-2xl font-semibold">Reports</h1>
      <ul className="grid gap-3 sm:grid-cols-2">
        {REPORTS.map((report) => (
          <li key={report.href}>
            <Link href={report.href} className="block rounded-lg border p-4 hover:bg-zinc-50 dark:hover:bg-zinc-900">
              <span className="font-medium">{report.title}</span>
              <span className="mt-1 block text-sm text-zinc-600 dark:text-zinc-400">{report.text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
