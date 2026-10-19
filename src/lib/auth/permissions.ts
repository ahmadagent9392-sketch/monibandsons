import type { StaffProfile } from "@/db/schema";

export type StaffRole = StaffProfile["role"];

// Single source of truth for which role may open which staff section.
// Used by the navigation AND by page guards (requireSection), so they cannot
// drift apart. Pure, no I/O: unit-tested in permissions.test.ts.
//
// Only sections whose access is decided in docs/domain.md are listed.
// Never loosen a rule here to "make it
// work"; the database (RLS / RPC) is the real enforcement.
export const SECTIONS = {
  dashboard: {
    label: "Dashboard",
    href: "/admin",
    roles: ["owner", "branch_manager", "cashier", "online_staff"],
  },
  pos: {
    label: "POS billing",
    href: "/admin/pos",
    roles: ["owner", "branch_manager", "cashier"],
  },
  orders: {
    label: "Online orders",
    href: "/admin/orders",
    roles: ["owner", "branch_manager", "online_staff"],
  },
  // Stock on hand: owner, branch_manager and cashier see their own branches
  // (003 D4). Writing (receive, adjust, thresholds) is owner + branch_manager
  // only; those pages and actions use requireRole, and the database enforces it.
  stock: {
    label: "Stock",
    href: "/admin/stock",
    roles: ["owner", "branch_manager", "cashier"],
  },
  // Reports: owner (all branches) and branch_manager (own branches) only
  // (005 D1). The dashboard shows sales and low stock to cashiers without this.
  // The database (RLS on invoices / stock_on_hand) limits the rows per branch.
  reports: {
    label: "Reports",
    href: "/admin/reports",
    roles: ["owner", "branch_manager"],
  },
  // Catalog admin is owner-only (002 D1). Read-only product views for other
  // roles arrive with POS (004), pending domain.md open question 14.
  products: {
    label: "Products",
    href: "/admin/products",
    roles: ["owner"],
  },
  categories: {
    label: "Categories",
    href: "/admin/categories",
    roles: ["owner"],
  },
  branches: {
    label: "Branches",
    href: "/admin/branches",
    roles: ["owner"],
  },
  staff: {
    label: "Staff",
    href: "/admin/staff",
    roles: ["owner"],
  },
  // Website contact-form messages: owner only (007 D1). The database (RLS and
  // set_inquiry_handled) enforces it too.
  inquiries: {
    label: "Inquiries",
    href: "/admin/inquiries",
    roles: ["owner"],
  },
  // Home page banners and featured products: owner only (008 D1). RLS on
  // site_banners / featured_products and the site-images bucket enforce it too.
  site: {
    label: "Website",
    href: "/admin/site",
    roles: ["owner"],
  },
} as const satisfies Record<
  string,
  { label: string; href: string; roles: readonly StaffRole[] }
>;

export type SectionKey = keyof typeof SECTIONS;

export function canAccess(role: StaffRole, section: SectionKey): boolean {
  return (SECTIONS[section].roles as readonly StaffRole[]).includes(role);
}

// POS discount (004 D1): owner and branch_manager only. The create_invoice RPC
// enforces the same rule; this decides whether the form shows the discount box.
export function canGiveDiscount(role: StaffRole): boolean {
  return role === "owner" || role === "branch_manager";
}

export function sectionsFor(role: StaffRole) {
  return (Object.keys(SECTIONS) as SectionKey[])
    .filter((key) => canAccess(role, key))
    .map((key) => ({ key, label: SECTIONS[key].label, href: SECTIONS[key].href }));
}
