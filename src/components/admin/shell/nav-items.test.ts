import { describe, expect, it } from "vitest";
import { SECTIONS, sectionsFor, type StaffRole } from "@/lib/auth/permissions";
import { isActivePath, NAV_GROUPS, navGroupsFor } from "./nav-items";

const ROLES: StaffRole[] = ["owner", "branch_manager", "cashier", "online_staff"];

describe("NAV_GROUPS", () => {
  it("puts every section in exactly one group", () => {
    const grouped = NAV_GROUPS.flatMap((g) => [...g.keys]).sort();
    expect(grouped).toEqual(Object.keys(SECTIONS).sort());
  });
});

describe("navGroupsFor", () => {
  it.each(ROLES)("%s gets exactly the sections sectionsFor gives, nothing more", (role) => {
    const keys = navGroupsFor(role).flatMap((g) => g.items.map((i) => i.key));
    expect(keys.sort()).toEqual(sectionsFor(role).map((s) => s.key).sort());
  });

  it("leaves out groups that have no section for the role", () => {
    const labels = navGroupsFor("online_staff").map((g) => g.label);
    expect(labels).toEqual(["Overview", "Online"]);
  });

  it("keeps the dashboard first", () => {
    expect(navGroupsFor("cashier")[0].items[0].key).toBe("dashboard");
  });
});

describe("isActivePath", () => {
  it("the dashboard matches only /admin", () => {
    expect(isActivePath("/admin", "/admin")).toBe(true);
    expect(isActivePath("/admin/stock", "/admin")).toBe(false);
  });

  it("a section matches itself and its sub-pages", () => {
    expect(isActivePath("/admin/stock", "/admin/stock")).toBe(true);
    expect(isActivePath("/admin/stock/receive", "/admin/stock")).toBe(true);
  });

  it("does not match a section that only shares a prefix", () => {
    expect(isActivePath("/admin/stocktake", "/admin/stock")).toBe(false);
    expect(isActivePath("/admin/products", "/admin/pos")).toBe(false);
  });
});
