import Link from "next/link";
import { ArrowRight, Boxes, CalendarDays, CalendarRange, GitCompare, TriangleAlert, type LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { requireSection } from "@/lib/auth/staff";

// Reports index (005 D1: owner and branch_manager). Each report is a page with a
// filter and a Print button; the figures follow the user's branches through RLS.
const ICONS: Record<string, LucideIcon> = {
  "/admin/reports/daily": CalendarDays,
  "/admin/reports/monthly": CalendarRange,
  "/admin/reports/branches": GitCompare,
  "/admin/reports/stock": Boxes,
  "/admin/reports/low-stock": TriangleAlert,
};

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
    <main className="mx-auto w-full max-w-6xl p-4 lg:p-8">
      <PageHeader title="Reports" description="Pick a report. Each one can be printed on A4." />
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {REPORTS.map((report) => {
          const Icon = ICONS[report.href] ?? Boxes;
          return (
            <li key={report.href}>
              <Link
                href={report.href}
                className="group flex h-full gap-4 rounded-2xl border bg-card p-5 shadow-xs transition hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-chart-1/10 text-chart-1">
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2 font-semibold">
                    {report.title}
                    <ArrowRight aria-hidden="true" className="size-4 text-muted-foreground transition group-hover:translate-x-0.5" />
                  </span>
                  <span className="mt-1 block text-sm text-muted-foreground">{report.text}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
