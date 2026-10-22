import { cn } from "@/lib/utils";
import { Skeleton } from "./skeleton";

// A titled block on a page (UI-01 P5): the card that holds a chart, a table or a
// summary, with a header (title, a line under it, something on the right) and an
// optional footer strip. Same look everywhere, so pages read as one product.
export function Panel({
  title,
  description,
  action,
  footer,
  flush,
  bodyClassName,
  className,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  footer?: React.ReactNode;
  /** No padding around the body, for a table that runs edge to edge. */
  flush?: boolean;
  /** Extra classes for the body, e.g. to centre a chart in a taller card. */
  bodyClassName?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("flex min-w-0 flex-col rounded-2xl border bg-card text-card-foreground shadow-xs", flush && "overflow-hidden", className)}>
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-5 pt-5">
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
        </div>
        {action && <div className="text-sm">{action}</div>}
      </header>
      <div className={cn("flex-1", flush ? "pt-4" : "px-5 py-4", bodyClassName)}>{children}</div>
      {footer && <footer className="rounded-b-2xl border-t bg-muted/40 px-5 py-3 text-sm">{footer}</footer>}
    </section>
  );
}

/** Placeholder with the same outer shape as a Panel, shown while its data loads. */
export function PanelSkeleton({ className, bodyClassName = "h-48" }: { className?: string; bodyClassName?: string }) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className={cn("rounded-2xl border bg-card p-5 shadow-xs", className)}
    >
      <Skeleton className="h-5 w-40" />
      <Skeleton className="mt-2 h-4 w-56" />
      <Skeleton className={cn("mt-5 rounded-xl", bodyClassName)} />
    </div>
  );
}

/** Placeholder shaped like a StatCard. */
export function StatCardSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="rounded-2xl border bg-card p-5 shadow-xs">
      <div className="flex items-start justify-between">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="size-10 rounded-xl" />
      </div>
      <Skeleton className="mt-4 h-8 w-32" />
      <Skeleton className="mt-3 h-5 w-28 rounded-full" />
    </div>
  );
}
