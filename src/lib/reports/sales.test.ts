import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  fetchSalesSummary,
  fillPeriods,
  mapSalesRows,
  salesByShop,
  sumPeriods,
  type SalesRow,
} from "./sales";
import { eachDay, monthPeriods } from "./period";

const row = (branchId: string, invoiceCount: number, totalPaisa: number): SalesRow => ({
  period: "2026-10-17",
  branchId,
  invoiceCount,
  subtotalPaisa: totalPaisa,
  discountPaisa: 0,
  totalPaisa,
});

describe("mapSalesRows", () => {
  it("renames the database columns", () => {
    expect(
      mapSalesRows([
        {
          period: "2026-10-17",
          branch_id: "b1",
          invoice_count: 3,
          subtotal_paisa: 1000,
          discount_paisa: 100,
          total_paisa: 900,
        },
      ]),
    ).toEqual([
      {
        period: "2026-10-17",
        branchId: "b1",
        invoiceCount: 3,
        subtotalPaisa: 1000,
        discountPaisa: 100,
        totalPaisa: 900,
      },
    ]);
  });

  it("maps no rows to no rows", () => {
    expect(mapSalesRows([])).toEqual([]);
  });
});

describe("salesByShop", () => {
  const shops = [
    { id: "a", name: "Alpha" },
    { id: "b", name: "Beta" },
  ];

  it("lists a shop with no sales as zero", () => {
    const out = salesByShop(shops, [row("a", 2, 5000)]);
    expect(out.lines).toEqual([
      { branchId: "a", name: "Alpha", invoiceCount: 2, subtotalPaisa: 5000, discountPaisa: 0, totalPaisa: 5000 },
      { branchId: "b", name: "Beta", invoiceCount: 0, subtotalPaisa: 0, discountPaisa: 0, totalPaisa: 0 },
    ]);
    expect(out.invoiceCount).toBe(2);
    expect(out.totalPaisa).toBe(5000);
  });

  it("adds several rows of one shop and totals every shop", () => {
    const out = salesByShop(shops, [row("a", 1, 100), row("a", 2, 250), row("b", 4, 1000)]);
    expect(out.lines.map((l) => [l.invoiceCount, l.totalPaisa])).toEqual([
      [3, 350],
      [4, 1000],
    ]);
    expect(out.invoiceCount).toBe(7);
    expect(out.totalPaisa).toBe(1350);
  });

  it("carries subtotal and discount per shop and in the totals", () => {
    const withDiscount = (branchId: string, count: number, sub: number, disc: number): SalesRow => ({
      period: "2026-10-01",
      branchId,
      invoiceCount: count,
      subtotalPaisa: sub,
      discountPaisa: disc,
      totalPaisa: sub - disc,
    });
    const out = salesByShop(shops, [withDiscount("a", 2, 1000, 100), withDiscount("b", 1, 500, 50)]);
    expect(out.lines.map((l) => [l.subtotalPaisa, l.discountPaisa, l.totalPaisa])).toEqual([
      [1000, 100, 900],
      [500, 50, 450],
    ]);
    expect(out).toMatchObject({ invoiceCount: 3, subtotalPaisa: 1500, discountPaisa: 150, totalPaisa: 1350 });
  });

  it("ignores a branch that is not in the shop list", () => {
    const out = salesByShop(shops, [row("godown", 1, 700), row("a", 1, 100)]);
    expect(out.totalPaisa).toBe(100);
    expect(out.lines).toHaveLength(2);
  });

  it("returns zero totals for no shops or no rows", () => {
    expect(salesByShop([], [row("a", 1, 100)])).toEqual({
      lines: [],
      invoiceCount: 0,
      subtotalPaisa: 0,
      discountPaisa: 0,
      totalPaisa: 0,
    });
    expect(salesByShop(shops, []).totalPaisa).toBe(0);
  });
});

describe("fillPeriods", () => {
  const dayRow = (period: string, branchId: string, count: number, sub: number, disc: number): SalesRow => ({
    period,
    branchId,
    invoiceCount: count,
    subtotalPaisa: sub,
    discountPaisa: disc,
    totalPaisa: sub - disc,
  });

  it("gives a zero line to every day with no sales, in date order", () => {
    const days = eachDay("2026-10-15", "2026-10-18");
    const lines = fillPeriods(days, [dayRow("2026-10-17", "a", 2, 1000, 100)]);
    expect(lines.map((l) => l.period)).toEqual(days);
    expect(lines.map((l) => l.totalPaisa)).toEqual([0, 0, 900, 0]);
    expect(lines[2]).toEqual({
      period: "2026-10-17",
      invoiceCount: 2,
      subtotalPaisa: 1000,
      discountPaisa: 100,
      totalPaisa: 900,
    });
  });

  it("adds the rows of several branches on the same day", () => {
    const lines = fillPeriods(["2026-10-17"], [
      dayRow("2026-10-17", "a", 1, 500, 0),
      dayRow("2026-10-17", "b", 3, 1500, 250),
    ]);
    expect(lines).toEqual([
      { period: "2026-10-17", invoiceCount: 4, subtotalPaisa: 2000, discountPaisa: 250, totalPaisa: 1750 },
    ]);
  });

  it("ignores rows outside the periods", () => {
    const lines = fillPeriods(["2026-10-17"], [dayRow("2026-10-18", "a", 1, 500, 0)]);
    expect(lines[0]?.totalPaisa).toBe(0);
  });

  it("fills 12 months", () => {
    const lines = fillPeriods(monthPeriods(2026), [dayRow("2026-03-01", "a", 5, 9000, 0)]);
    expect(lines).toHaveLength(12);
    expect(lines.filter((l) => l.totalPaisa > 0).map((l) => l.period)).toEqual(["2026-03-01"]);
  });

  it("returns no lines for no periods", () => {
    expect(fillPeriods([], [dayRow("2026-10-17", "a", 1, 500, 0)])).toEqual([]);
  });
});

describe("sumPeriods", () => {
  it("adds every column, and the total equals subtotal minus discount", () => {
    const lines = fillPeriods(["2026-10-16", "2026-10-17"], [
      { period: "2026-10-16", branchId: "a", invoiceCount: 1, subtotalPaisa: 700, discountPaisa: 0, totalPaisa: 700 },
      { period: "2026-10-17", branchId: "a", invoiceCount: 2, subtotalPaisa: 1000, discountPaisa: 100, totalPaisa: 900 },
    ]);
    const sum = sumPeriods(lines);
    expect(sum).toEqual({ invoiceCount: 3, subtotalPaisa: 1700, discountPaisa: 100, totalPaisa: 1600 });
    expect(sum.totalPaisa).toBe(sum.subtotalPaisa - sum.discountPaisa);
  });

  it("is all zero for no lines", () => {
    expect(sumPeriods([])).toEqual({ invoiceCount: 0, subtotalPaisa: 0, discountPaisa: 0, totalPaisa: 0 });
  });
});

describe("fetchSalesSummary", () => {
  const clientReturning = (result: { data: unknown; error: unknown }) => {
    const rpc = vi.fn().mockResolvedValue(result);
    return { client: { rpc } as unknown as SupabaseClient, rpc };
  };

  it("passes the range, grain and branch to sales_summary", async () => {
    const { client, rpc } = clientReturning({ data: [], error: null });
    await fetchSalesSummary(client, { from: "2026-10-17", to: "2026-10-17", grain: "total" });
    expect(rpc).toHaveBeenCalledWith("sales_summary", {
      p_from: "2026-10-17",
      p_to: "2026-10-17",
      p_grain: "total",
      p_branch_id: null,
    });
  });

  it("returns mapped rows", async () => {
    const { client } = clientReturning({
      data: [
        {
          period: "2026-10-17",
          branch_id: "b1",
          invoice_count: 1,
          subtotal_paisa: 500,
          discount_paisa: 0,
          total_paisa: 500,
        },
      ],
      error: null,
    });
    const rows = await fetchSalesSummary(client, {
      from: "2026-10-17",
      to: "2026-10-17",
      grain: "day",
      branchId: "b1",
    });
    expect(rows).toEqual([row("b1", 1, 500)]);
  });

  it("returns null when the call fails", async () => {
    const { client } = clientReturning({ data: null, error: { code: "23514" } });
    expect(
      await fetchSalesSummary(client, { from: "2026-10-17", to: "2026-10-17", grain: "day" }),
    ).toBeNull();
  });
});
