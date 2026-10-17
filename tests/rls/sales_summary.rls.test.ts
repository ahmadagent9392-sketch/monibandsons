import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adminClient,
  ALL_ACTORS,
  PERMISSION_DENIED,
  seedBranchIds,
  signedInClients,
  type Actor,
} from "./helpers";

const tmp = "rls-tmp-summary-";
const CHECK_VIOLATION = "23514";
// created_by is NOT NULL (default auth.uid()); the service role has no auth.uid().
const ACTOR = "00000000-0000-0000-0000-000000000001";
// All rows are dated in 1991 (Karachi time is UTC+5), so they never mix with real
// sales or with the invoices the other RLS files create "now".
const YEAR = 1991;

type Row = {
  period: string;
  branch_id: string;
  invoice_count: number;
  subtotal_paisa: number;
  discount_paisa: number;
  total_paisa: number;
};

describe("sales_summary", () => {
  const admin = adminClient();
  let clients: Record<Actor, SupabaseClient>;
  let shop: string;
  let godown: string;
  let seq = 0;
  const stamp = Date.now();

  const insertInvoice = async (
    branchId: string,
    createdAt: string,
    subtotal: number,
    discount: number,
  ) => {
    seq += 1;
    const total = subtotal - discount;
    const { error } = await admin.from("invoices").insert({
      branch_id: branchId,
      number: `${tmp}${stamp}-${seq}`,
      year: YEAR,
      seq: seq + (stamp % 100000),
      subtotal_paisa: subtotal,
      discount_paisa: discount,
      total_paisa: total,
      cash_received_paisa: total,
      created_by: ACTOR,
      created_at: createdAt,
    });
    if (error) throw new Error(error.message);
  };

  beforeAll(async () => {
    clients = await signedInClients(ALL_ACTORS);
    ({ shop, godown } = await seedBranchIds());
    // Shop. Times are UTC; Karachi is 5 hours ahead.
    await insertInvoice(shop, "1991-03-10T10:00:00Z", 1000, 100); // 10 Mar 15:00
    await insertInvoice(shop, "1991-03-10T18:59:59Z", 2000, 0); // 10 Mar 23:59:59
    await insertInvoice(shop, "1991-03-10T19:00:00Z", 500, 0); // 11 Mar 00:00:00
    await insertInvoice(shop, "1991-03-31T19:30:00Z", 100, 0); // 1 Apr 00:30 (UTC still 31 Mar)
    await insertInvoice(shop, "1991-04-02T08:00:00Z", 3000, 500); // 2 Apr 13:00
    // Godown: a real sale cannot happen there (create_invoice refuses), so this
    // row only proves that a user who may not see the godown never sums it.
    await insertInvoice(godown, "1991-03-10T10:00:00Z", 700, 0);
  });

  afterAll(async () => {
    await admin.from("invoices").delete().like("number", `${tmp}%`);
  });

  const summary = async (
    actor: Actor,
    from: string,
    to: string,
    grain: string,
    branch: string | null = null,
  ) => {
    const { data, error } = await clients[actor].rpc("sales_summary", {
      p_from: from,
      p_to: to,
      p_grain: grain,
      p_branch_id: branch,
    });
    return { rows: (data ?? []) as Row[], error };
  };

  /** Compact rows for one branch: [period, count, subtotal, discount, total]. */
  const forBranch = (rows: Row[], branchId: string) =>
    rows
      .filter((r) => r.branch_id === branchId)
      .map((r) => [r.period, r.invoice_count, r.subtotal_paisa, r.discount_paisa, r.total_paisa]);

  describe("who sees which branches", () => {
    it("owner gets the shop and the godown", async () => {
      const { rows, error } = await summary("owner", "1991-03-10", "1991-03-10", "day");
      expect(error).toBeNull();
      expect(forBranch(rows, shop)).toEqual([["1991-03-10", 2, 3000, 100, 2900]]);
      expect(forBranch(rows, godown)).toEqual([["1991-03-10", 1, 700, 0, 700]]);
    });

    it.each(["manager", "cashier"] as const)("%s gets only their own shop", async (actor) => {
      const { rows, error } = await summary(actor, "1991-03-10", "1991-03-10", "day");
      expect(error).toBeNull();
      expect(forBranch(rows, shop)).toEqual([["1991-03-10", 2, 3000, 100, 2900]]);
      expect(rows.some((r) => r.branch_id === godown)).toBe(false);
    });

    it("a manager who asks for the godown gets nothing", async () => {
      const { rows, error } = await summary("manager", "1991-03-10", "1991-03-10", "day", godown);
      expect(error).toBeNull();
      expect(rows).toEqual([]);
    });

    it.each(["online", "inactive"] as const)("%s gets no rows", async (actor) => {
      const { rows, error } = await summary(actor, "1991-03-01", "1991-04-30", "total");
      expect(error).toBeNull();
      expect(rows).toEqual([]);
    });

    it("anonymous cannot call it", async () => {
      const { data, error } = await clients.anon.rpc("sales_summary", {
        p_from: "1991-03-01",
        p_to: "1991-03-31",
        p_grain: "day",
      });
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(data).toBeNull();
    });
  });

  describe("grains", () => {
    it("day: one row per Karachi day, cut at Karachi midnight", async () => {
      const { rows } = await summary("owner", "1991-03-01", "1991-03-31", "day", shop);
      expect(forBranch(rows, shop)).toEqual([
        ["1991-03-10", 2, 3000, 100, 2900],
        // 19:00 UTC is 00:00 in Karachi, so this sale belongs to 11 March.
        ["1991-03-11", 1, 500, 0, 500],
      ]);
    });

    it("month: a sale at 00:30 on 1 April Karachi time (31 March in UTC) counts in April", async () => {
      const { rows } = await summary("owner", "1991-03-01", "1991-04-30", "month", shop);
      expect(forBranch(rows, shop)).toEqual([
        ["1991-03-01", 3, 3500, 100, 3400],
        ["1991-04-01", 2, 3100, 500, 2600],
      ]);
    });

    it("total: one row per branch for the whole range, dated at the start", async () => {
      const { rows } = await summary("owner", "1991-03-01", "1991-04-30", "total");
      expect(forBranch(rows, shop)).toEqual([["1991-03-01", 5, 6600, 600, 6000]]);
      expect(forBranch(rows, godown)).toEqual([["1991-03-01", 1, 700, 0, 700]]);
    });

    it("the branch filter keeps only that branch for the owner", async () => {
      const { rows } = await summary("owner", "1991-03-01", "1991-04-30", "total", shop);
      expect(rows.map((r) => r.branch_id)).toEqual([shop]);
    });
  });

  describe("range edges (dates are inclusive, in Karachi time)", () => {
    it("the last second before Karachi midnight is still the old day", async () => {
      const { rows } = await summary("owner", "1991-03-10", "1991-03-10", "total", shop);
      expect(forBranch(rows, shop)).toEqual([["1991-03-10", 2, 3000, 100, 2900]]);
    });

    it("Karachi midnight starts the new day", async () => {
      const { rows } = await summary("owner", "1991-03-11", "1991-03-11", "total", shop);
      expect(forBranch(rows, shop)).toEqual([["1991-03-11", 1, 500, 0, 500]]);
    });

    it("31 March (Karachi) holds nothing, although the UTC date has a sale", async () => {
      const { rows, error } = await summary("owner", "1991-03-31", "1991-03-31", "total", shop);
      expect(error).toBeNull();
      expect(rows).toEqual([]);
    });

    it("1 April (Karachi) holds the 00:30 sale", async () => {
      const { rows } = await summary("owner", "1991-04-01", "1991-04-01", "total", shop);
      expect(forBranch(rows, shop)).toEqual([["1991-04-01", 1, 100, 0, 100]]);
    });

    it("a range with no sales returns no rows", async () => {
      const { rows, error } = await summary("owner", "1991-05-01", "1991-05-31", "day");
      expect(error).toBeNull();
      expect(rows).toEqual([]);
    });
  });

  describe("bad input is rejected", () => {
    it.each([
      ["an unknown grain", "1991-03-01", "1991-03-31", "week"],
      ["an empty grain", "1991-03-01", "1991-03-31", ""],
      ["a start after the end", "1991-03-31", "1991-03-01", "day"],
    ] as const)("%s", async (_label, from, to, grain) => {
      const { rows, error } = await summary("owner", from, to, grain);
      expect(error?.code).toBe(CHECK_VIOLATION);
      expect(rows).toEqual([]);
    });

    it("rejects a range of 1830 days but accepts 1829", async () => {
      // 1990-01-01 + 1830 days = 1995-01-05 (1992 is a leap year)
      const tooLong = await summary("owner", "1990-01-01", "1995-01-05", "total");
      expect(tooLong.error?.code).toBe(CHECK_VIOLATION);
      const longest = await summary("owner", "1990-01-01", "1995-01-04", "total");
      expect(longest.error).toBeNull();
    });

    it("rejects a missing date or grain", async () => {
      const noFrom = await clients.owner.rpc("sales_summary", {
        p_from: null,
        p_to: "1991-03-31",
        p_grain: "day",
      });
      expect(noFrom.error?.code).toBe(CHECK_VIOLATION);
      const noGrain = await clients.owner.rpc("sales_summary", {
        p_from: "1991-03-01",
        p_to: "1991-03-31",
        p_grain: null,
      });
      expect(noGrain.error?.code).toBe(CHECK_VIOLATION);
    });
  });
});
