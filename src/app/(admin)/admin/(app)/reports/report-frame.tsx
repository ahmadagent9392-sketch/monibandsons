import Link from "next/link";
import { PrintButton } from "@/components/print-button";
import { buttonVariants } from "@/components/ui/button";

// Shared frame of every report (005 D3): title, what the figures cover, and a Print
// button. Reports are printed from the browser on A4; the staff header and
// navigation are print:hidden in the layout, so the title and subtitle here are what
// ends up at the top of the paper.
export function ReportFrame({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 print:max-w-none print:p-0">
      <style>{`@page { size: A4; margin: 12mm; }`}</style>

      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{title}</h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400 print:text-black">{subtitle}</p>
        </div>
        <div className="flex gap-2 print:hidden">
          <Link href="/admin/reports" className={buttonVariants({ variant: "outline" })}>
            All reports
          </Link>
          <PrintButton />
        </div>
      </div>

      {children}
    </main>
  );
}
