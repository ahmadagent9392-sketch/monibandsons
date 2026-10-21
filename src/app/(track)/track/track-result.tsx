import Link from "next/link";
import { formatPaisa } from "@/lib/money";
import { statusLabel } from "@/lib/orders/order";
import { formatTrackTime, summarise, type TrackResult } from "@/lib/orders/track";

/** What the customer sees after a match (013 D1): status, timeline, summary. No staff names, no reasons. */
export function TrackResultView({ result }: { result: TrackResult }) {
  const summary = summarise(result);

  return (
    <section aria-label="Your order" className="space-y-6 rounded-lg border p-5">
      <div>
        <p className="text-sm text-muted-foreground">
          Order <span className="font-mono">{result.number}</span>, placed {formatTrackTime(result.created_at)}
        </p>
        <p className="mt-1 text-xl font-semibold">{summary.statusLabel}</p>
        <p className="mt-1">{summary.statusText}</p>
        {summary.slip && <p className="mt-2 text-sm">{summary.slip}</p>}
        {summary.showSlipLink && (
          <p className="mt-1 text-sm">
            <Link href="/payment-slip" className="font-medium underline">
              Upload your payment slip
            </Link>
          </p>
        )}
      </div>

      <div>
        <h2 className="mb-2 font-semibold">Progress</h2>
        <ol className="space-y-1 text-sm">
          {result.history.map((entry, index) => (
            <li key={`${entry.status}-${index}`} className="flex justify-between gap-4">
              <span>{statusLabel(entry.status)}</span>
              <span className="text-muted-foreground">{formatTrackTime(entry.at)}</span>
            </li>
          ))}
        </ol>
      </div>

      <div>
        <h2 className="mb-2 font-semibold">Your items</h2>
        <ul className="space-y-1 text-sm">
          {result.lines.map((line, index) => (
            <li key={`${line.name}-${index}`} className="flex justify-between gap-4">
              <span>
                {line.name} × {line.quantity} {line.unit}
              </span>
              <span>Rs {formatPaisa(line.line_total_paisa)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 flex justify-between gap-4 font-semibold">
          <span>Total</span>
          <span>Rs {formatPaisa(result.total_paisa)}</span>
        </p>
      </div>

      <dl className="space-y-1 text-sm">
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Pickup or delivery</dt>
          <dd>{summary.fulfilment}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">Payment</dt>
          <dd>{summary.payment}</dd>
        </div>
      </dl>
    </section>
  );
}
