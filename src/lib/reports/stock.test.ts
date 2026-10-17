import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildStockRows, fetchStockRows } from "./stock";

const branches = [
  { id: "b1", name: "Main Shop" },
  { id: "b2", name: "Godown" },
];
const products = [
  { id: "p1", name: "Cement", unit: "bag" },
  { id: "p2", name: "Wire", unit: "m" },
];
const view = (branch: string, product: string, onHand: number, min: number | null, low: boolean) => ({
  branch_id: branch,
  product_id: product,
  on_hand: onHand,
  min_quantity: min,
  is_low: low,
});

describe("buildStockRows", () => {
  it("sorts by branch name, then product name", () => {
    const rows = buildStockRows(
      [view("b1", "p2", 5, null, false), view("b2", "p1", 0, 3, true), view("b1", "p1", 9, 2, false)],
      products,
      branches,
    );
    expect(rows.map((r) => [r.branchName, r.productName])).toEqual([
      ["Godown", "Cement"],
      ["Main Shop", "Cement"],
      ["Main Shop", "Wire"],
    ]);
  });

  it("carries unit, quantities and the low flag", () => {
    const [row] = buildStockRows([view("b2", "p1", 0, 3, true)], products, branches);
    expect(row).toEqual({
      branchId: "b2",
      branchName: "Godown",
      productId: "p1",
      productName: "Cement",
      unit: "bag",
      onHand: 0,
      minQuantity: 3,
      isLow: true,
    });
  });

  it("shows a dash when a name is missing", () => {
    const [row] = buildStockRows([view("zz", "yy", 1, null, false)], products, branches);
    expect(row).toMatchObject({ branchName: "—", productName: "—", unit: "" });
  });
});

describe("fetchStockRows", () => {
  /** Fake client: the view answers `stock` page by page, products answers `prods`. */
  const fakeClient = (stock: unknown[], prods: unknown[] | null = products) => {
    const eq = vi.fn();
    const stockQuery = {
      select: vi.fn(() => stockQuery),
      order: vi.fn(() => stockQuery),
      eq: eq.mockImplementation(() => stockQuery),
      range: vi.fn(async (from: number, to: number) => ({
        data: stock.slice(from, to + 1),
        error: null,
      })),
    };
    const prodQuery = {
      select: vi.fn(() => prodQuery),
      order: vi.fn(() => prodQuery),
      range: vi.fn(async (from: number, to: number) =>
        prods ? { data: prods.slice(from, to + 1), error: null } : { data: null, error: { message: "boom" } },
      ),
    };
    const from = vi.fn((table: string) => (table === "stock_on_hand" ? stockQuery : prodQuery));
    return { client: { from } as unknown as SupabaseClient, eq, from };
  };

  it("returns rows with names", async () => {
    const { client } = fakeClient([view("b1", "p1", 4, 2, false)]);
    const rows = await fetchStockRows(client, branches);
    expect(rows).toHaveLength(1);
    expect(rows?.[0]).toMatchObject({ productName: "Cement", branchName: "Main Shop" });
  });

  it("filters by branch and by low only when asked", async () => {
    const plain = fakeClient([]);
    await fetchStockRows(plain.client, branches);
    expect(plain.eq).not.toHaveBeenCalled();

    const filtered = fakeClient([]);
    await fetchStockRows(filtered.client, branches, { branchId: "b1", lowOnly: true });
    expect(filtered.eq).toHaveBeenCalledWith("branch_id", "b1");
    expect(filtered.eq).toHaveBeenCalledWith("is_low", true);
  });

  it("does not read products when there are no stock rows", async () => {
    const { client, from } = fakeClient([]);
    expect(await fetchStockRows(client, branches)).toEqual([]);
    expect(from).not.toHaveBeenCalledWith("products");
  });

  it("reads past 1000 rows", async () => {
    const many = Array.from({ length: 2300 }, (_, i) => view("b1", `p${i}`, i, null, false));
    const { client } = fakeClient(many, []);
    const rows = await fetchStockRows(client, branches);
    expect(rows).toHaveLength(2300);
  });

  it("returns null when the product query fails", async () => {
    const { client } = fakeClient([view("b1", "p1", 4, 2, false)], null);
    expect(await fetchStockRows(client, branches)).toBeNull();
  });
});
