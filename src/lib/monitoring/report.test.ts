import { beforeEach, describe, expect, it, vi } from "vitest";

const captureException = vi.fn();
vi.mock("@sentry/nextjs", () => ({ captureException: (error: unknown) => captureException(error) }));

import { isBrowserOnlyError, reportBrowserError } from "./report";

describe("reportBrowserError", () => {
  beforeEach(() => captureException.mockReset());

  it("reports an error that has no digest (it happened in the browser)", () => {
    const error = new Error("boom");
    reportBrowserError(error);
    expect(captureException).toHaveBeenCalledWith(error);
  });

  it("does not report an error with a digest again (the server already did)", () => {
    reportBrowserError(Object.assign(new Error("boom"), { digest: "123" }));
    expect(captureException).not.toHaveBeenCalled();
    expect(isBrowserOnlyError({ digest: "123" })).toBe(false);
    expect(isBrowserOnlyError({})).toBe(true);
  });
});
