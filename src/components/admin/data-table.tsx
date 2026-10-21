import { cn } from "@/lib/utils";

// Frame for a table (UI-01 P5): a rounded card that scrolls sideways inside itself,
// so a wide table never stretches the page on a phone. The page keeps its own
// <table> markup and rows; this only supplies the look (header band, row dividers,
// zebra rows, cell padding). Put `min-w-[...]` on the table when it needs a width.
export function DataTable({
  className,
  bare,
  children,
}: {
  className?: string;
  /** No border or rounded corners, for a table inside a flush Panel. */
  bare?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "relative overflow-x-auto bg-card text-sm",
        bare ? "border-t" : "rounded-xl border",
        "[&_table]:w-full [&_table]:text-left",
        "[&_thead]:bg-muted/60 [&_thead]:text-xs [&_thead]:tracking-wide [&_thead]:text-muted-foreground [&_thead]:uppercase",
        "[&_th]:px-3 [&_th]:py-2.5 [&_th]:font-medium sm:[&_th]:px-4",
        "[&_td]:px-3 [&_td]:py-2.5 sm:[&_td]:px-4",
        "[&_tbody_tr]:border-t [&_tbody_tr:nth-child(even)]:bg-muted/30",
        "[&_tfoot_tr]:border-t [&_tfoot_tr]:bg-muted/60 [&_tfoot_td]:px-3 [&_tfoot_td]:py-2.5 sm:[&_tfoot_td]:px-4",
        "print:overflow-visible print:rounded-none print:border-0",
        className,
      )}
    >
      {children}
    </div>
  );
}
