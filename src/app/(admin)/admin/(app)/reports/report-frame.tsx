import Link from "next/link";
import { PageHeader } from "@/components/admin/page-header";
import { PrintButton } from "@/components/print-button";
import { buttonVariants } from "@/components/ui/button";

// Shared frame of every report (005 D3): title, what the figures cover, and a Print
// button. Reports are printed from the browser on A4; the staff menu and the header
// buttons are print:hidden, so the title and subtitle here are what ends up at the top
// of the paper.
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
    <main className="mx-auto w-full max-w-6xl p-4 lg:p-8 print:max-w-none print:p-0">
      <style>{`@page { size: A4; margin: 12mm; }`}</style>

      <PageHeader
        title={title}
        description={subtitle}
        actions={
          <>
            <Link href="/admin/reports" className={buttonVariants({ variant: "outline" })}>
              All reports
            </Link>
            <PrintButton />
          </>
        }
      />

      {children}
    </main>
  );
}
