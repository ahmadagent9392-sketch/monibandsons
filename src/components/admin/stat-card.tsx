import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type StatChange = { text: string; direction: "up" | "down" | "flat" };

const CHANGE_CLASS: Record<StatChange["direction"], string> = {
  up: "text-success-foreground",
  down: "text-destructive",
  flat: "text-muted-foreground",
};

const ARROW: Record<StatChange["direction"], string> = { up: "▲", down: "▼", flat: "–" };

// One figure on the dashboard (UI-01 P5): a small label, the value, and optionally a
// change against an earlier period and a hint line. The arrow and the sign in `text`
// say the direction, so colour is never the only signal.
export function StatCard({
  label,
  value,
  icon: Icon,
  change,
  hint,
  className,
}: {
  label: string;
  value: React.ReactNode;
  icon?: LucideIcon;
  change?: StatChange | null;
  hint?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("rounded-xl border bg-card p-4 text-card-foreground", className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{label}</p>
        {Icon && (
          <span aria-hidden="true" className="grid size-8 place-items-center rounded-lg bg-accent text-accent-foreground">
            <Icon className="size-4" />
          </span>
        )}
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
      {(change || hint) && (
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          {change && (
            <span className={cn("font-medium", CHANGE_CLASS[change.direction])}>
              <span aria-hidden="true">{ARROW[change.direction]}</span> {change.text}
            </span>
          )}
          {hint && <span>{hint}</span>}
        </p>
      )}
    </div>
  );
}
