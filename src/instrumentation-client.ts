import { sentryOptions } from "@/lib/monitoring/options";

// Error monitoring in the browser (014 D3). The SDK is about 137 KB compressed, so it is
// only fetched when a DSN is set: NEXT_PUBLIC_* is replaced at build time, and with no
// DSN this whole branch, and the SDK with it, is left out of the visitor's download.
if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
  void import("@sentry/nextjs").then((Sentry) => Sentry.init(sentryOptions()));
}
