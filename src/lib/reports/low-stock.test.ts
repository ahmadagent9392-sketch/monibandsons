import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildLowStockItems, fetchLowStock } from "./low-stock";

const branches = [
  { id: "b1", name: "Main Shop" },
  { id: "b2", name: "Godown" },
];
const products = [
  { id: "p1", name: "Cement", unit: "bag" },
  { id: "p2", name: "Wire", unit: "m" },
];

describe("buildLowStockItems", () => {
  it("adds product and branch names, keeping the row order", () => {
    const items = buildLowStockItems(
      [
        { branch_id: "b2", product_id: "p2", on_hand: "0", min_quantity: "5" },
        { branch_id: "b1", product_id: "p1", on_hand: 2.5, min_quantity: 3 },
      ],
      products,
      branches,
    );
    expect(items).toEqual([
      { branchId: "b2", branchName: "Godown", productName: "Wire", unit: "m", onHand: "0", minQuantity: "5" },
      { branchId: "b1", branchName: "Main Shop", productName: "Cement", unit: "bag", onHand: 2.5, minQuantity: 3 },
    ]);
  });

  it("shows a dash when a name is missing", () => {
    const [item] = buildLowStockItems(
      [{ branch_id: "zz", product_id: "yy", on_hand: 1, min_quantity: null }],
      products,
      branches,
    );
    expect(item).toMatchObject({ branchName: "—", productName: "—", unit: "", minQuantity: null });
  });
});

describe("fetchLowStock", () => {
  /** A fake client: stock_on_hand answers `stock`, products answers `prods`. */
  const fakeClient = (
    stock: { data: unknown; count: number | null; error: unknown },
    prods: { data: unknown; error: unknown } = { data: products, error: null },
  ) => {
    const range = vi.fn().mockResolvedValue(stock);
    const order = vi.fn().mockReturnValue({ range });
    const eq = vi.fn().mockReturnValue({ order });
    const stockSelect = vi.fn().mockReturnValue({ eq });
    const inFn = vi.fn().mockResolvedValue(prods);
    const prodSelect = vi.fn().mockReturnValue({ in: inFn });
    const from = vi.fn((table: string) =>
      table === "stock_on_hand" ? { select: stockSelect } : { select: prodSelect },
    );
    return { client: { from } as unknown as SupabaseClient, eq, order, range, stockSelect };
  };

  it("asks for low rows only, least stock first, and returns the total count", async () => {
    const { client, eq, order, range } = fakeClient({
      data: [{ branch_id: "b1", product_id: "p1", on_hand: 1, min_quantity: 2 }],
      count: 14,
      error: null,
    });
    const result = await fetchLowStock(client, branches, 10);
    expect(eq).toHaveBeenCalledWith("is_low", true);
    expect(order).toHaveBeenCalledWith("on_hand", { ascending: true });
    expect(range).toHaveBeenCalledWith(0, 9);
    expect(result?.total).toBe(14);
    expect(result?.items).toHaveLength(1);
    expect(result?.items[0]).toMatchObject({ productName: "Cement", branchName: "Main Shop" });
  });

  it("returns an empty list when nothing is low", async () => {
    const { client } = fakeClient({ data: [], count: 0, error: null });
    expect(await fetchLowStock(client, branches, 10)).toEqual({ items: [], total: 0 });
  });

  it("returns null when the stock query fails", async () => {
    const { client } = fakeClient({ data: null, count: null, error: { message: "boom" } });
    expect(await fetchLowStock(client, branches, 10)).toBeNull();
  });

  it("returns null when the product query fails", async () => {
    const { client } = fakeClient(
      { data: [{ branch_id: "b1", product_id: "p1", on_hand: 1, min_quantity: 2 }], count: 1, error: null },
      { data: null, error: { message: "boom" } },
    );
    expect(await fetchLowStock(client, branches, 10)).toBeNull();
  });
});
