import { DIVISIONS } from "@/content/site";

/** The fixed pages of the business website (007) for /sitemap.xml. The home page is "/". */
export function sitePagePaths(): string[] {
  return [
    "/",
    "/about",
    ...DIVISIONS.map((division) => `/divisions/${division.slug}`),
    "/contact",
  ];
}
