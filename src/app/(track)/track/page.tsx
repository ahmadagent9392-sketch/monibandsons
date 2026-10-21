import type { Metadata } from "next";
import { Suspense } from "react";
import { initialTrackNumber } from "@/lib/orders/track";
import { trackOrder } from "./actions";
import { TrackForm } from "./track-form";

// Personal page (013 P4): not indexed, not in the sitemap, never cached.
export const metadata: Metadata = {
  title: "Track your order",
  robots: { index: false, follow: false },
};

// The confirmation screen links here with only the order number (013 P5); the
// phone is never put in an address (013 D3).
async function TrackFormWithNumber({ searchParams }: { searchParams: PageProps<"/track">["searchParams"] }) {
  const params = await searchParams;
  return <TrackForm action={trackOrder} initialNumber={initialTrackNumber(params.number)} />;
}

export default function TrackPage({ searchParams }: PageProps<"/track">) {
  return (
    <main className="mx-auto w-full max-w-xl px-4 py-8">
      <h1 className="mb-2 text-2xl font-semibold">Track your order</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        Enter your order number and the phone number you gave when ordering to see where your order stands.
      </p>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <TrackFormWithNumber searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
