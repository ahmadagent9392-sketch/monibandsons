import { cn } from "@/lib/utils";

// Grey pulsing placeholder (UI-01 P5) shown while a block of a page loads.
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("animate-pulse rounded-md bg-muted", className)} />;
}
