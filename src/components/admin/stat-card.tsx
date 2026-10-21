import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type StatChange = { text: string; direction: "up" | "down" | "flat" };
export type StatTone = "indigo" | "teal" | "amber" | "rose";

// Pill behind the change text. The arrow and the sign in the text say the direction too,
// so colour is never the only signal.
const CHANGE_CLASS: Record<StatChange["direction"], string> = {
  up: "bg-success text-success-foreground",
  down: "bg-destructive/10 text-destructive",
  flat: "bg-muted text-muted-foreground",
};

const ARROW: Record<StatChange["direction"], string> = { up: "▲", down: "▼", flat: "–" };

// Icon chip colours, spelled out so Tailwind can see every class.
const TONE_CLASS: Record<StatTone, string> = {
  indigo: "bg-chart-1/10 text-chart-1",
  teal: "bg-chart-2/15 text-chart-2",
  amber: "bg-chart-3/20 text-warning-foreground",
  rose: "bg-chart-4/10 text-chart-4",
};

// One figure on the dashboard (UI-01 P5): a small label, the value, and optionally a
// change against an earlier period and a hint line. With `href` the whole card is a link.
export function StatCard({
  label,
  value,
  icon: Icon,
  tone = "indigo",
  change,
  hint,
  href,
  className,
}: {
  label: string;
  value: React.ReactNode;
  icon?: LucideIcon;
  tone?: StatTone;
  change?: StatChange | null;
  hint?: React.ReactNode;
  href?: string;
  className?: string;
}) {
  const classes = cn(
    "block rounded-2xl border bg-card p-4 text-card-foreground shadow-xs sm:p-5",
    href && "transition hover:-translate-y-0.5 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
    className,
  );
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        {Icon && (
          <span aria-hidden="true" className={cn("grid size-10 shrink-0 place-items-center rounded-xl", TONE_CLASS[tone])}>
            <Icon className="size-5" />
          </span>
        )}
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums sm:mt-3">{value}</p>
      {(change || hint) && (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {change && (
            <span className={cn("rounded-full px-2 py-0.5 font-medium", CHANGE_CLASS[change.direction])}>
              <span aria-hidden="true">{ARROW[change.direction]}</span> {change.text}
            </span>
          )}
          {hint && <span>{hint}</span>}
        </p>
      )}
    </>
  );

  return href ? (
    <Link href={href} className={classes}>
      {body}
    </Link>
  ) : (
    <div className={classes}>{body}</div>
  );
}
