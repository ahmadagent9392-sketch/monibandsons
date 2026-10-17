import { cn } from "@/lib/utils";

// "In stock" / "Out of stock" only: the quantity is never shown (006 D1).
export function StockBadge({ inStock }: { inStock: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
        inStock
          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
          : "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
      )}
    >
      {inStock ? "In stock" : "Out of stock"}
    </span>
  );
}
