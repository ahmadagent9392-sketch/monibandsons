import { sectionsFor, type SectionKey, type StaffRole } from "@/lib/auth/permissions";

// Which sidebar group each staff section sits in (UI-01 P2). Which sections a
// person gets is still decided only by sectionsFor() in lib/auth/permissions.ts;
// this file only arranges them. Pure, no I/O: unit-tested in nav-items.test.ts.
export const NAV_GROUPS = [
  { label: "Overview", keys: ["dashboard"] },
  { label: "Sales", keys: ["pos", "reports"] },
  { label: "Online", keys: ["orders", "inquiries", "site"] },
  { label: "Stock", keys: ["stock"] },
  { label: "Catalogue", keys: ["products", "categories"] },
  { label: "Admin", keys: ["branches", "staff"] },
] as const satisfies readonly { label: string; keys: readonly SectionKey[] }[];

export type NavItem = { key: SectionKey; label: string; href: string };
export type NavGroup = { label: string; items: NavItem[] };

/** The groups this role sees, in menu order; a group with no sections is left out. */
export function navGroupsFor(role: StaffRole): NavGroup[] {
  const allowed = sectionsFor(role);
  return NAV_GROUPS.map((group) => ({
    label: group.label,
    items: group.keys.flatMap((key) => allowed.filter((s) => s.key === key)),
  })).filter((group) => group.items.length > 0);
}

/**
 * Whether the link for `href` is the current page. The dashboard (`/admin`) matches
 * only itself; every other section also matches its sub-pages (`/admin/stock/receive`).
 */
export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}
