import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// "Nothing here" block (UI-01 P5): a calm centred message instead of a bare line of
// text, with an optional next step (a link or button) underneath.
export function EmptyState({
  title,
  description,
  icon: Icon,
  action,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  icon?: LucideIcon;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center rounded-xl border border-dashed bg-card px-4 py-10 text-center", className)}>
      {Icon && (
        <span aria-hidden="true" className="mb-3 grid size-10 place-items-center rounded-full bg-muted text-muted-foreground">
          <Icon className="size-5" />
        </span>
      )}
      <p className="font-medium">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
