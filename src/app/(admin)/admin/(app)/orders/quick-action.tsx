"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { StatusFormState } from "@/lib/orders/order";
import { changeOrderStatus } from "./[id]/actions";

// The one "next step" button of a board row (012 D3). Only convenience:
// change_order_status re-checks role, branch and move, and a row that has moved
// since the page loaded gets its "has changed" message here.
export function QuickAction({ orderId, to, label }: { orderId: string; to: string; label: string }) {
  const [state, formAction, pending] = useActionState<StatusFormState, FormData>(changeOrderStatus, undefined);

  return (
    <form action={formAction} className="space-y-1">
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="to" value={to} />
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending ? "Saving…" : label}
      </Button>
      {state?.error && (
        <p role="alert" className="max-w-48 text-xs text-destructive">
          {state.error}
        </p>
      )}
    </form>
  );
}
