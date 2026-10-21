/**
 * An error with a digest was thrown on the server, where onRequestError has already
 * reported it. Only errors without one come from the browser and still need reporting.
 */
export function isBrowserOnlyError(error: { digest?: string }): boolean {
  return !error.digest;
}

/**
 * Called by the error pages so a browser-side crash reaches Sentry too. The SDK is
 * loaded only now, and only when a DSN is set, so visitors never download it otherwise.
 */
export function reportBrowserError(error: Error & { digest?: string }): void {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN || !isBrowserOnlyError(error)) return;
  void import("@sentry/nextjs").then((Sentry) => Sentry.captureException(error));
}
