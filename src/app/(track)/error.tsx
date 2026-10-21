"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { reportBrowserError } from "@/lib/monitoring/report";

// Shown when the tracking page itself crashes (014). A lookup that simply finds
// nothing never gets here: that is the normal "not found" message.
export default function TrackError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => reportBrowserError(error), [error]);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-16 text-center">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p role="alert" className="mt-2 text-muted-foreground">
        We could not open the tracking page. Please try again in a moment, or contact the shop.
      </p>
      <Button className="mt-6" onClick={() => retry()}>
        Try again
      </Button>
    </main>
  );
}
