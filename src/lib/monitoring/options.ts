import type { BrowserOptions } from "@sentry/nextjs";
import { scrubBreadcrumb, scrubEvent, type Breadcrumb, type ScrubbableEvent } from "./scrub";

// What Sentry 11 may collect (014 P4). Its defaults collect nearly everything, so
// every item is switched off here; scrubEvent is a second line of defence.
export const DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
} satisfies NonNullable<BrowserOptions["dataCollection"]>;

// Shared Sentry settings. Without NEXT_PUBLIC_SENTRY_DSN nothing is sent and the
// app runs as before. No performance tracing, no session replay.
// NEXT_PUBLIC_* is referenced literally so Next.js inlines it for the browser.
export function sentryOptions(): BrowserOptions {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim() || undefined;
  return {
    dsn,
    enabled: Boolean(dsn),
    environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
    dataCollection: DATA_COLLECTION,
    tracesSampleRate: 0,
    beforeSend: (event) => scrubEvent(event as unknown as ScrubbableEvent) as unknown as typeof event,
    beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb as unknown as Breadcrumb) as unknown as typeof crumb,
  };
}
