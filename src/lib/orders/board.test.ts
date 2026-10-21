import { describe, expect, it } from "vitest";
import type { StaffRole } from "@/lib/auth/permissions";
import {
  BOARD_TABS,
  boardHref,
  boardSearch,
  formatBadge,
  parseBoardParams,
  quickNextAction,
  whatsappLink,
  type BoardParams,
} from "./board";
import { ORDER_STATUSES, type OrderStatus } from "./order";

const SHOP = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

const base: BoardParams = { status: "pending", branch: null, q: "", page: 1 };

describe("BOARD_TABS", () => {
  it("lists the 7 statuses in order, then All", () => {
    expect(BOARD_TABS.map((t) => t.value)).toEqual([...ORDER_STATUSES.map((s) => s.value), "all"]);
  });
});

describe("parseBoardParams", () => {
  it("defaults to the Pending tab", () => {
    expect(parseBoardParams({})).toEqual(base);
  });

  it("reads every status and All", () => {
    for (const tab of BOARD_TABS) expect(parseBoardParams({ status: tab.value }).status).toBe(tab.value);
  });

  it("falls back to Pending on junk", () => {
    expect(parseBoardParams({ status: "shipped" }).status).toBe("pending");
    expect(parseBoardParams({ status: "" }).status).toBe("pending");
  });

  it("takes the first value of a repeated parameter", () => {
    expect(parseBoardParams({ status: ["ready", "all"] }).status).toBe("ready");
  });

  it("lower-cases a branch id and drops junk", () => {
    expect(parseBoardParams({ branch: SHOP.toUpperCase() }).branch).toBe(SHOP);
    expect(parseBoardParams({ branch: "x" }).branch).toBeNull();
    expect(parseBoardParams({ branch: "" }).branch).toBeNull();
  });

  it("trims the search and cuts it at 30 characters", () => {
    expect(parseBoardParams({ q: "  0300  " }).q).toBe("0300");
    expect(parseBoardParams({ q: "a".repeat(80) }).q).toHaveLength(30);
  });

  it("reads the page like the old list", () => {
    expect(parseBoardParams({ page: "3" }).page).toBe(3);
    expect(parseBoardParams({ page: "-1" }).page).toBe(1);
    expect(parseBoardParams({ page: "abc" }).page).toBe(1);
  });
});

describe("boardSearch", () => {
  it("ignores empty or unusable text", () => {
    expect(boardSearch("")).toBeNull();
    expect(boardSearch("   ")).toBeNull();
    expect(boardSearch("ali")).toBeNull();
    expect(boardSearch("123")).toBeNull();
  });

  it("matches a full order number in any case", () => {
    expect(boardSearch("WEB-2026-000123")).toEqual({ column: "number", pattern: "%WEB-2026-000123%" });
    expect(boardSearch("web-2026-000123")).toEqual({ column: "number", pattern: "%WEB-2026-000123%" });
  });

  it("matches a partial order number", () => {
    expect(boardSearch("web-2026")).toEqual({ column: "number", pattern: "%WEB-2026%" });
    expect(boardSearch("web2026")).toEqual({ column: "number", pattern: "%WEB-2026%" });
    expect(boardSearch("2026-000123")).toEqual({ column: "number", pattern: "%2026-000123%" });
  });

  it("refuses a web-looking text with wildcard or odd characters", () => {
    expect(boardSearch("web%")).toBeNull();
    expect(boardSearch("web_2026")).toBeNull();
  });

  it("matches a phone by its digits, however it was typed", () => {
    expect(boardSearch("0300-1234567")).toEqual({ column: "customer_phone", pattern: "%0%3%0%0%1%2%3%4%5%6%7%" });
    expect(boardSearch("+92 300 1234567")?.column).toBe("customer_phone");
    expect(boardSearch("1234")).toEqual({ column: "customer_phone", pattern: "%1%2%3%4%" });
  });

  it("never puts a wildcard or comma from the user into the pattern", () => {
    expect(boardSearch("03%0")).toBeNull();
    expect(boardSearch("0300,1234")).toBeNull();
  });
});

describe("boardHref", () => {
  it("leaves out the defaults", () => {
    expect(boardHref(base)).toBe("/admin/orders");
  });

  it("spells out All and other tabs", () => {
    expect(boardHref(base, { status: "all" })).toBe("/admin/orders?status=all");
    expect(boardHref(base, { status: "ready" })).toBe("/admin/orders?status=ready");
  });

  it("keeps filters when paging", () => {
    const current: BoardParams = { status: "all", branch: SHOP, q: "0300", page: 2 };
    expect(boardHref(current, { page: 3 })).toBe(`/admin/orders?status=all&branch=${SHOP}&q=0300&page=3`);
  });

  it("starts again from page 1 when a filter changes", () => {
    const current: BoardParams = { status: "all", branch: null, q: "", page: 4 };
    expect(boardHref(current, { status: "ready" })).toBe("/admin/orders?status=ready");
    expect(boardHref(current, { q: "ali" })).toBe("/admin/orders?status=all&q=ali");
  });

  it("encodes the search text", () => {
    expect(boardHref(base, { q: "a b&c" })).toBe("/admin/orders?q=a+b%26c");
  });

  it("can clear a branch", () => {
    expect(boardHref({ ...base, branch: SHOP }, { branch: null })).toBe("/admin/orders");
  });
});

type Order = Parameters<typeof quickNextAction>[0];
const order = (over: Partial<Order> = {}): Order => ({
  status: "confirmed",
  fulfilment: "pickup",
  paymentMethod: "cod",
  branchId: SHOP,
  paymentProofStatus: null,
  ...over,
});

describe("quickNextAction", () => {
  it("offers the next simple step to owner, manager and online_staff", () => {
    for (const role of ["owner", "branch_manager", "online_staff"] as StaffRole[]) {
      expect(quickNextAction(order({ status: "confirmed" }), role, [SHOP])?.to).toBe("processing");
      expect(quickNextAction(order({ status: "processing" }), role, [SHOP])?.to).toBe("ready");
    }
  });

  it("sends Ready pickup to Completed and Ready delivery to Dispatched", () => {
    expect(quickNextAction(order({ status: "ready", fulfilment: "pickup" }), "owner", [])?.to).toBe("completed");
    expect(quickNextAction(order({ status: "ready", fulfilment: "delivery" }), "owner", [])?.to).toBe("dispatched");
  });

  it("sends Dispatched to Completed", () => {
    expect(quickNextAction(order({ status: "dispatched", fulfilment: "delivery" }), "online_staff", [])?.to).toBe(
      "completed",
    );
  });

  it("never offers Confirm, even for a COD pickup order", () => {
    for (const paymentMethod of ["cod", "bank_transfer"] as const) {
      expect(quickNextAction(order({ status: "pending", paymentMethod, paymentProofStatus: "approved" }), "owner", [])).toBeNull();
    }
  });

  it("has nothing for Completed or Cancelled", () => {
    expect(quickNextAction(order({ status: "completed" }), "owner", [])).toBeNull();
    expect(quickNextAction(order({ status: "cancelled" }), "owner", [])).toBeNull();
  });

  it("has nothing for a cashier", () => {
    for (const s of ORDER_STATUSES.map((x) => x.value as OrderStatus)) {
      expect(quickNextAction(order({ status: s }), "cashier", [SHOP])).toBeNull();
    }
  });

  it("limits a manager to their own shops", () => {
    expect(quickNextAction(order({ branchId: OTHER }), "branch_manager", [SHOP])).toBeNull();
    expect(quickNextAction(order({ branchId: SHOP }), "branch_manager", [SHOP])?.to).toBe("processing");
    // The owner is not limited by branch.
    expect(quickNextAction(order({ branchId: OTHER }), "owner", [])?.to).toBe("processing");
  });

  it("returns a forward action, never Cancel", () => {
    for (const status of ORDER_STATUSES.map((x) => x.value as OrderStatus)) {
      expect(quickNextAction(order({ status }), "owner", [])?.kind ?? "forward").toBe("forward");
    }
  });
});

describe("whatsappLink", () => {
  const text = (url: string | null) => decodeURIComponent(new URL(url as string).searchParams.get("text") ?? "");

  it("turns 03xx into 923xx", () => {
    const url = whatsappLink("0300-1234567", "WEB-2026-000123", "ready");
    expect(url).toMatch(/^https:\/\/wa\.me\/923001234567\?text=/);
    expect(text(url)).toContain("WEB-2026-000123");
    expect(text(url)).toContain("Ready");
  });

  it("adds the tracking address when given, and not otherwise (013 P6)", () => {
    const withLink = text(whatsappLink("03001234567", "WEB-2026-000123", "ready", "https://example.pk/track"));
    expect(withLink).toContain("https://example.pk/track");
    expect(withLink).toContain("order number and phone number");
    expect(text(whatsappLink("03001234567", "WEB-2026-000123", "ready"))).not.toContain("/track");
    expect(whatsappLink("+1 415 555 0100", "N", "pending", "https://example.pk/track")).toBeNull();
  });

  it("keeps a leading 92, with or without +", () => {
    expect(whatsappLink("+92 300 1234567", "N", "pending")).toMatch(/wa\.me\/923001234567\?/);
    expect(whatsappLink("923001234567", "N", "pending")).toMatch(/wa\.me\/923001234567\?/);
  });

  it("accepts a landline written with its area code", () => {
    expect(whatsappLink("042-1234567", "N", "pending")).toMatch(/wa\.me\/92421234567\?/);
  });

  it("gives no link for other numbers", () => {
    expect(whatsappLink("+1 415 555 0100", "N", "pending")).toBeNull();
    expect(whatsappLink("3001234567", "N", "pending")).toBeNull();
    expect(whatsappLink("0092 300 1234567", "N", "pending")).toBeNull();
    expect(whatsappLink("", "N", "pending")).toBeNull();
  });

  it("gives no link for a number of the wrong length", () => {
    expect(whatsappLink("0300123", "N", "pending")).toBeNull();
    expect(whatsappLink("030012345678901", "N", "pending")).toBeNull();
    expect(whatsappLink("92300123", "N", "pending")).toBeNull();
  });

  it("names every status in the message", () => {
    for (const { value, label } of ORDER_STATUSES) {
      expect(text(whatsappLink("03001234567", "N", value))).toContain(label);
    }
  });

  it("encodes the message", () => {
    expect(whatsappLink("03001234567", "N", "ready")).not.toMatch(/ /);
  });
});

describe("formatBadge", () => {
  it("shows nothing for zero or a bad count", () => {
    expect(formatBadge(0)).toBeNull();
    expect(formatBadge(-3)).toBeNull();
    expect(formatBadge(Number.NaN)).toBeNull();
  });

  it("shows the number up to 99 and 99+ above", () => {
    expect(formatBadge(1)).toBe("1");
    expect(formatBadge(99)).toBe("99");
    expect(formatBadge(100)).toBe("99+");
    expect(formatBadge(5000)).toBe("99+");
  });
});
