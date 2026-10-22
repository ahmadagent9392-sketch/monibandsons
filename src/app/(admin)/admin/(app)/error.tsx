"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { reportBrowserError } from "@/lib/monitoring/report";

// Shown inside the staff area when a page crashes (014). The staff menu stays;
// only this page is replaced.
export default function AdminError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => reportBrowserError(error), [error]);

  return (
    <div className="mx-auto max-w-md p-8 py-16 text-center">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p role="alert" className="mt-2 text-muted-foreground">
        This page could not be shown. Try again. If it keeps happening, tell the owner.
      </p>
      <Button className="mt-6" onClick={() => retry()}>
        Try again
      </Button>
    </div>
  );
}
