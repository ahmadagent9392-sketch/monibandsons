import { afterEach, describe, expect, it, vi } from "vitest";
import { DATA_COLLECTION, sentryOptions } from "./options";

afterEach(() => vi.unstubAllEnvs());

describe("sentryOptions", () => {
  it("is off without a DSN", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    expect(sentryOptions()).toMatchObject({ dsn: undefined, enabled: false });
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "   ");
    expect(sentryOptions().enabled).toBe(false);
  });

  it("is on with a DSN, without tracing", () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://key@o1.ingest.sentry.io/2");
    expect(sentryOptions()).toMatchObject({
      dsn: "https://key@o1.ingest.sentry.io/2",
      enabled: true,
      tracesSampleRate: 0,
    });
  });

  it("collects no user, cookie, header, body, query or variable data", () => {
    expect(sentryOptions().dataCollection).toBe(DATA_COLLECTION);
    expect(DATA_COLLECTION).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    });
  });

  it("scrubs every event and breadcrumb before sending", () => {
    const options = sentryOptions();
    const sent = options.beforeSend?.(
      { message: "x 03001234567", user: { id: "1" }, request: { url: "/a?q=1", data: "secret" } } as never,
      {},
    );
    expect(sent).toEqual({ message: "x [phone]", request: { url: "/a" } });
    const crumb = options.beforeBreadcrumb?.({ message: "03001234567", data: { a: 1 } } as never);
    expect(crumb).toEqual({ message: "[phone]" });
  });
});
