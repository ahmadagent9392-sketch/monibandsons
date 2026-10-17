import { describe, expect, it } from "vitest";
import { sitePagePaths } from "./pages";

describe("sitePagePaths", () => {
  it("lists the home, about, three division and contact pages", () => {
    expect(sitePagePaths()).toEqual([
      "/",
      "/about",
      "/divisions/associates",
      "/divisions/solution-hub",
      "/divisions/social-media",
      "/contact",
    ]);
  });

  it("has no duplicates and never lists an admin page", () => {
    const paths = sitePagePaths();
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths.some((path) => path.startsWith("/admin"))).toBe(false);
  });
});
