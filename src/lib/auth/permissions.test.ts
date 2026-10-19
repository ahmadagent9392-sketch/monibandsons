import { describe, expect, it } from "vitest";
import { canAccess, canGiveDiscount, sectionsFor, SECTIONS, type StaffRole } from "./permissions";

const ROLES: StaffRole[] = ["owner", "branch_manager", "cashier", "online_staff"];

describe("canGiveDiscount", () => {
  it.each([
    ["owner", true],
    ["branch_manager", true],
    ["cashier", false],
    ["online_staff", false],
  ] as const)("%s -> %s", (role, expected) => {
    expect(canGiveDiscount(role)).toBe(expected);
  });
});

describe("sectionsFor", () => {
  it("owner sees every section", () => {
    expect(sectionsFor("owner").map((s) => s.key)).toEqual([
      "dashboard",
      "pos",
      "orders",
      "stock",
      "reports",
      "products",
      "categories",
      "branches",
      "staff",
      "inquiries",
      "site",
    ]);
  });

  it("branch_manager sees no owner-only sections", () => {
    expect(sectionsFor("branch_manager").map((s) => s.key)).toEqual([
      "dashboard",
      "pos",
      "orders",
      "stock",
      "reports",
    ]);
  });

  it("cashier sees POS and stock but never online orders", () => {
    expect(sectionsFor("cashier").map((s) => s.key)).toEqual(["dashboard", "pos", "stock"]);
  });

  it("online_staff sees online orders but never POS", () => {
    expect(sectionsFor("online_staff").map((s) => s.key)).toEqual([
      "dashboard",
      "orders",
    ]);
  });
});

describe("canAccess", () => {
  it("only the owner can open products, categories, branches and staff", () => {
    for (const role of ROLES) {
      expect(canAccess(role, "products")).toBe(role === "owner");
      expect(canAccess(role, "categories")).toBe(role === "owner");
      expect(canAccess(role, "branches")).toBe(role === "owner");
      expect(canAccess(role, "staff")).toBe(role === "owner");
    }
  });

  it("only the owner can open website inquiries", () => {
    for (const role of ROLES) {
      expect(canAccess(role, "inquiries")).toBe(role === "owner");
    }
  });

  it("only the owner can open the website content admin", () => {
    for (const role of ROLES) {
      expect(canAccess(role, "site")).toBe(role === "owner");
    }
  });

  it("owner, branch_manager and cashier can open stock; online_staff cannot", () => {
    for (const role of ROLES) {
      expect(canAccess(role, "stock")).toBe(role !== "online_staff");
    }
  });

  it("only owner and branch_manager can open reports", () => {
    for (const role of ROLES) {
      expect(canAccess(role, "reports")).toBe(role === "owner" || role === "branch_manager");
    }
  });

  it("every role can open the dashboard", () => {
    for (const role of ROLES) expect(canAccess(role, "dashboard")).toBe(true);
  });

  it("agrees with sectionsFor for every role and section", () => {
    for (const role of ROLES) {
      const visible = new Set(sectionsFor(role).map((s) => s.key));
      for (const key of Object.keys(SECTIONS) as (keyof typeof SECTIONS)[]) {
        expect(canAccess(role, key)).toBe(visible.has(key));
      }
    }
  });
});
