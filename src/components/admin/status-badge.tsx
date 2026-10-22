import type { PaymentProofStatus } from "@/lib/orders/order";
import { statusLabel } from "@/lib/orders/order";
import { proofStatusLabel } from "@/lib/orders/slip";
import { orderStatusTone, slipStatusTone, type StatusTone } from "@/lib/orders/status-tone";
import { cn } from "@/lib/utils";

// Colour comes from the admin theme tokens (success / warning / info / danger). The text always
// says the status in words, so colour is never the only signal.
const TONE_CLASS: Record<StatusTone, string> = {
  neutral: "bg-muted text-muted-foreground",
  info: "bg-info text-info-foreground",
  success: "bg-success text-success-foreground",
  warning: "bg-warning text-warning-foreground",
  danger: "bg-danger text-danger-foreground",
};

export function Badge({ tone, className, children }: { tone: StatusTone; className?: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        TONE_CLASS[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** An online order's status: "Pending", "Confirmed", … */
export function OrderStatusBadge({ status }: { status: string }) {
  return <Badge tone={orderStatusTone(status)}>{statusLabel(status)}</Badge>;
}

/** A bank-transfer slip's review status: "Waiting for review", "Approved", "Rejected". */
export function SlipStatusBadge({ status }: { status: PaymentProofStatus }) {
  return <Badge tone={slipStatusTone(status)}>{proofStatusLabel(status)}</Badge>;
}
