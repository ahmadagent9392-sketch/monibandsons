"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ORDER_LIMITS } from "@/lib/orders/order";
import { isPdf, proofStatusLabel, type PaymentProof, type ReviewFormState } from "@/lib/orders/slip";
import { reviewPaymentSlip } from "./actions";

// The "Payment slip" section (011 P5-P7). Hiding the buttons is only a
// convenience; review_payment_proof decides. The links are short-lived signed
// URLs made with the viewer's own session, so storage RLS decides who gets one.

export type ProofView = PaymentProof & {
  /** A short-lived link, or null when it could not be made. */
  url: string | null;
  /** Date and time, already formatted on the server. */
  receivedAt: string;
  decidedAt: string | null;
};

function ReviewForm({ orderId }: { orderId: string }) {
  const [state, formAction, pending] = useActionState<ReviewFormState, FormData>(reviewPaymentSlip, undefined);
  const [mode, setMode] = useState<"approve" | "reject" | null>(null);
  const [reason, setReason] = useState("");

  if (mode === null) {
    return (
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => setMode("approve")}>
          Approve slip
        </Button>
        <Button type="button" variant="destructive" onClick={() => setMode("reject")}>
          Reject slip
        </Button>
      </div>
    );
  }

  const approve = mode === "approve";
  return (
    <form action={formAction} className="w-full space-y-3 rounded-lg border p-3 sm:w-auto sm:min-w-80">
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="decision" value={approve ? "approved" : "rejected"} />

      {approve ? (
        <p className="text-sm">
          Approve this slip? The order can then be confirmed. An approval cannot be undone; a mistake is fixed by
          cancelling the order.
        </p>
      ) : (
        <div className="space-y-1">
          <Label htmlFor="slip-reject-reason">Reason (optional, staff only)</Label>
          <textarea
            id="slip-reject-reason"
            name="reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            maxLength={ORDER_LIMITS.reason}
            className="w-full rounded-md border bg-transparent px-3 py-2 text-sm"
            aria-invalid={state?.field === "reason" ? true : undefined}
            aria-describedby={state?.field === "reason" ? "slip-review-error" : undefined}
          />
          <p className="text-sm text-muted-foreground">
            The customer can then upload a new slip. Tell them why by phone.
          </p>
        </div>
      )}

      {state?.error && (
        <p id="slip-review-error" role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant={approve ? "default" : "destructive"} disabled={pending}>
          {pending ? "Saving…" : approve ? "Yes, approve" : "Yes, reject"}
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => setMode(null)}>
          Back
        </Button>
      </div>
    </form>
  );
}

function ProofFile({ proof }: { proof: ProofView }) {
  if (!proof.url) {
    return <p className="text-sm text-muted-foreground">The file could not be loaded. Reload the page.</p>;
  }
  if (isPdf(proof.contentType)) {
    return (
      <a href={proof.url} target="_blank" rel="noopener noreferrer" className="text-sm font-medium underline">
        Open PDF
      </a>
    );
  }
  return (
    <a href={proof.url} target="_blank" rel="noopener noreferrer" className="block">
      {/* A short-lived signed URL: next/image would cache and optimise it for no gain. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={proof.url} alt="Payment slip" className="max-h-96 w-auto max-w-full rounded-md border" />
      <span className="mt-1 block text-sm font-medium underline">Open full size</span>
    </a>
  );
}

function ProofNote({ proof }: { proof: ProofView }) {
  return (
    <p className="text-sm text-muted-foreground">
      {proofStatusLabel(proof.status)} · uploaded {proof.receivedAt}
      {proof.decidedAt && ` · decided ${proof.decidedAt}`}
      {proof.reviewReason && ` · reason: ${proof.reviewReason}`}
    </p>
  );
}

export function SlipReview({
  orderId,
  proofs,
  canReview,
  awaiting,
}: {
  orderId: string;
  proofs: ProofView[];
  canReview: boolean;
  /** A bank-transfer order with no slip yet. */
  awaiting: boolean;
}) {
  const [newest, ...earlier] = proofs;
  return (
    <section aria-labelledby="slip-heading" className="rounded-2xl border bg-card p-5 shadow-xs">
      <h2 id="slip-heading" className="mb-3 text-base font-semibold tracking-tight">
        Payment slip
      </h2>

      {!newest ? (
        <p className="text-sm text-muted-foreground">
          {awaiting ? "No slip yet. The customer uploads it on the website, or tell them to." : "No slip."}
        </p>
      ) : (
        <div className="space-y-3">
          <ProofNote proof={newest} />
          <ProofFile proof={newest} />
          {canReview && newest.status === "submitted" && <ReviewForm orderId={orderId} />}
        </div>
      )}

      {earlier.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer font-medium">Earlier slips ({earlier.length})</summary>
          <ul className="mt-3 space-y-4">
            {earlier.map((proof) => (
              <li key={proof.id} className="space-y-2">
                <ProofNote proof={proof} />
                <ProofFile proof={proof} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
