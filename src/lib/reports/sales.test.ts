import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchSalesSummary, mapSalesRows, salesByShop, type SalesRow } from "./sales";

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
      { branchId: "a", name: "Alpha", invoiceCount: 2, totalPaisa: 5000 },
      { branchId: "b", name: "Beta", invoiceCount: 0, totalPaisa: 0 },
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

  it("ignores a branch that is not in the shop list", () => {
    const out = salesByShop(shops, [row("godown", 1, 700), row("a", 1, 100)]);
    expect(out.totalPaisa).toBe(100);
    expect(out.lines).toHaveLength(2);
  });

  it("returns zero totals for no shops or no rows", () => {
    expect(salesByShop([], [row("a", 1, 100)])).toEqual({ lines: [], invoiceCount: 0, totalPaisa: 0 });
    expect(salesByShop(shops, []).totalPaisa).toBe(0);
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
