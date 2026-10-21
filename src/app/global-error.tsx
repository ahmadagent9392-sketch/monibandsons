"use client";

import { useEffect } from "react";
import { reportBrowserError } from "@/lib/monitoring/report";

// Last resort (014): replaces the whole page, including the root layout, so it has
// to bring its own html and body and cannot rely on the site's stylesheet.
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => reportBrowserError(error), [error]);

  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0, padding: "4rem 1rem", textAlign: "center" }}>
        <h1 style={{ fontSize: "1.5rem", fontWeight: 600 }}>Something went wrong</h1>
        <p role="alert" style={{ color: "#555", marginTop: "0.5rem" }}>
          We could not load this page. Please try again in a moment.
        </p>
        <button
          type="button"
          onClick={() => retry()}
          style={{ marginTop: "1.5rem", padding: "0.5rem 1rem", borderRadius: 6, border: "1px solid #888", cursor: "pointer" }}
        >
          Try again
        </button>
      </body>
    </html>
  );
}
