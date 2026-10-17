import { defineConfig } from "vitest/config";

// RLS integration tests run against the STAGING project (see docs/setup.md).
// Not part of `pnpm test` / CI. Run with `pnpm test:rls`.
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/rls/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
