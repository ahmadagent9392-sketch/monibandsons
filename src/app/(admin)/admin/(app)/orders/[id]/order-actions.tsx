"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  ORDER_LIMITS,
  statusLabel,
  type BranchChoice,
  type OrderAction,
  type StatusFormState,
} from "@/lib/orders/order";
import { changeOrderStatus } from "./actions";

// One button per allowed move (010 P9). Hiding a button is only a convenience;
// change_order_status decides. Inputs are controlled so a refused submit keeps
// what was typed (the form resets itself after an action).

function ActionForm({
  orderId,
  action,
  branches,
}: {
  orderId: string;
  action: OrderAction;
  branches: BranchChoice[];
}) {
  const [state, formAction, pending] = useActionState<StatusFormState, FormData>(changeOrderStatus, undefined);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [branchId, setBranchId] = useState("");

  const cancel = action.kind === "cancel";
  // Cancel always asks first (it moves stock); a delivery Confirm needs a branch.
  const needsPanel = cancel || action.needsBranch;
  const showPanel = needsPanel && open;
  const errorId = `status-error-${action.to}`;

  if (action.blocked) {
    return (
      <div>
        <Button type="button" disabled>
          {action.label}
        </Button>
        <p className="mt-1 text-sm text-muted-foreground">{action.blocked}</p>
      </div>
    );
  }

  if (needsPanel && !showPanel) {
    return (
      <Button type="button" variant={cancel ? "destructive" : "default"} onClick={() => setOpen(true)}>
        {action.label}
      </Button>
    );
  }

  return (
    <form
      action={formAction}
      className={needsPanel ? "w-full space-y-3 rounded-lg border p-3 sm:w-auto sm:min-w-80" : "space-y-2"}
    >
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="to" value={action.to} />

      {action.needsBranch && (
        <div className="space-y-1">
          <Label htmlFor={`branch-${action.to}`}>Deduct stock from</Label>
          <select
            id={`branch-${action.to}`}
            name="branchId"
            value={branchId}
            onChange={(event) => setBranchId(event.target.value)}
            required
            className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
            aria-invalid={state?.field === "branchId" ? true : undefined}
            aria-describedby={state?.field === "branchId" ? errorId : undefined}
          >
            <option value="" disabled>
              Choose a branch
            </option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
          {branches.length === 0 && (
            <p className="text-sm text-muted-foreground">No branch is available to you.</p>
          )}
        </div>
      )}

      {cancel && (
        <div className="space-y-1">
          <Label htmlFor={`reason-${action.to}`}>
            {action.reasonRequired ? "Reason (required)" : "Reason (optional)"}
          </Label>
          <textarea
            id={`reason-${action.to}`}
            name="reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            maxLength={ORDER_LIMITS.reason}
            required={action.reasonRequired}
            className="w-full rounded-md border bg-transparent px-3 py-2 text-sm"
            aria-invalid={state?.field === "reason" ? true : undefined}
            aria-describedby={state?.field === "reason" ? errorId : undefined}
          />
          <p className="text-sm text-muted-foreground">
            Stock for this order goes back to the shelf, if it was already taken.
          </p>
        </div>
      )}

      {state?.error && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant={cancel ? "destructive" : "default"} disabled={pending}>
          {pending ? "Saving…" : cancel ? "Yes, cancel order" : action.label}
        </Button>
        {needsPanel && (
          <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>
            {cancel ? "Keep order" : "Back"}
          </Button>
        )}
      </div>
    </form>
  );
}

export function OrderActions({
  orderId,
  status,
  actions,
  branches,
}: {
  orderId: string;
  status: string;
  actions: OrderAction[];
  branches: BranchChoice[];
}) {
  if (actions.length === 0) return null;
  return (
    <section aria-labelledby="order-actions-heading" className="rounded-2xl border bg-card p-5 shadow-xs">
      <h2 id="order-actions-heading" className="mb-3 text-base font-semibold tracking-tight">
        Change status
      </h2>
      <p className="mb-3 text-sm text-muted-foreground">Now: {statusLabel(status)}</p>
      <div className="flex flex-wrap items-start gap-3">
        {actions.map((action) => (
          // Keyed by status so the inputs start fresh after each move.
          <ActionForm key={`${status}-${action.to}`} orderId={orderId} action={action} branches={branches} />
        ))}
      </div>
    </section>
  );
}
