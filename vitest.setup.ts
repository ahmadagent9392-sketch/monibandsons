import { vi } from "vitest";

// connection() only works inside a Next.js request, and unit tests call staff code
// (requireStaff) outside one. Everything else in next/server stays real.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: async () => {},
}));
