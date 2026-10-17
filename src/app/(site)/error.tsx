"use client";

import { Button } from "@/components/ui/button";

// Shown when the catalogue could not be read. A failed read is never presented
// as "no products".
export default function SiteError({ unstable_retry }: { error: Error; unstable_retry: () => void }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-16 text-center">
      <h1 className="text-2xl font-semibold">Something went wrong</h1>
      <p role="alert" className="mt-2 text-muted-foreground">
        We could not load this page. Please try again in a moment.
      </p>
      <Button className="mt-6" onClick={() => unstable_retry()}>
        Try again
      </Button>
    </main>
  );
}
