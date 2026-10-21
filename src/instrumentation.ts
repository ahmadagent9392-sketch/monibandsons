import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/monitoring/options";

// Error monitoring on the server (014 D3). Off without NEXT_PUBLIC_SENTRY_DSN.
export function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") Sentry.init(sentryOptions());
}

// Errors thrown while rendering, in route handlers and in server actions.
export const onRequestError = Sentry.captureRequestError;
