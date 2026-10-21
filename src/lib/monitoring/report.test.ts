import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const captureException = vi.fn();
vi.mock("@sentry/nextjs", () => ({ captureException: (error: unknown) => captureException(error) }));

import { isBrowserOnlyError, reportBrowserError } from "./report";

describe("reportBrowserError", () => {
  beforeEach(() => captureException.mockReset());
  afterEach(() => vi.unstubAllEnvs());

  it("reports an error that has no digest (it happened in the browser)", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://key@o1.ingest.sentry.io/2");
    const error = new Error("boom");
    reportBrowserError(error);
    await vi.waitFor(() => expect(captureException).toHaveBeenCalledWith(error));
  });

  it("does not report an error with a digest again (the server already did)", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://key@o1.ingest.sentry.io/2");
    reportBrowserError(Object.assign(new Error("boom"), { digest: "123" }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(captureException).not.toHaveBeenCalled();
    expect(isBrowserOnlyError({ digest: "123" })).toBe(false);
    expect(isBrowserOnlyError({})).toBe(true);
  });

  it("does nothing, and loads nothing, without a DSN", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    reportBrowserError(new Error("boom"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(captureException).not.toHaveBeenCalled();
  });
});
