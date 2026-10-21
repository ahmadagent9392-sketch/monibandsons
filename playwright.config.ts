import { defineConfig } from "@playwright/test";

// Golden-path browser tests (004). They run against the STAGING project through
// `pnpm dev` (which reads .env.local), as the seeded test users. Not part of
// `pnpm check` or CI. Run with `pnpm test:e2e`.
//
// Browser: the Microsoft Edge already installed on Windows, so no download is
// needed. Use another one with E2E_BROWSER_CHANNEL (e.g. "chrome"), or set it to
// "chromium" after `pnpm exec playwright install chromium`.
const channel = process.env.E2E_BROWSER_CHANNEL ?? "msedge";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "./test-results",
  use: {
    baseURL: "http://localhost:3000",
    channel: channel === "chromium" ? undefined : channel,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "pnpm dev",
    url: "http://localhost:3000/admin/login",
    reuseExistingServer: true,
    timeout: 180_000,
    // The specs place many orders from one address; an empty secret switches the
    // rate limits (014) off for the server Playwright starts. Next.js does not
    // override a variable that is already set, so .env.local cannot turn them back on.
    env: { RATE_LIMIT_SECRET: "" },
  },
});
