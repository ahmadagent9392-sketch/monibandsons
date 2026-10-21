import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/monitoring/options";

// Error monitoring in the browser (014 D3). Off without NEXT_PUBLIC_SENTRY_DSN.
Sentry.init(sentryOptions());
