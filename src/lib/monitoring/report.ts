import * as Sentry from "@sentry/nextjs";

/**
 * An error with a digest was thrown on the server, where onRequestError has already
 * reported it. Only errors without one come from the browser and still need reporting.
 */
export function isBrowserOnlyError(error: { digest?: string }): boolean {
  return !error.digest;
}

/** Called by the error pages so a browser-side crash reaches Sentry too. */
export function reportBrowserError(error: Error & { digest?: string }): void {
  if (isBrowserOnlyError(error)) Sentry.captureException(error);
}
