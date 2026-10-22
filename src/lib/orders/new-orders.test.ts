import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  countPendingOrders,
  countSlipsToReview,
  fetchNewOrderCounts,
  fetchOrdersDashboard,
  ordersNavLabel,
  pendingSummary,
  slipSummary,
} from "./new-orders";

// A fake query builder that records the filters and answers with a count.
function fakeClient(answer: (filters: Record<string, string>) => { count: number | null; error: unknown }) {
  const calls: { table: string; options: unknown; filters: Record<string, string> }[] = [];
  const client = {
    from(table: string) {
      return {
        select(_columns: string, options: unknown) {
          const filters: Record<string, string> = {};
          calls.push({ table, options, filters });
          const builder = {
            eq(column: string, value: string) {
              filters[column] = value;
              return builder;
            },
            then(resolve: (value: unknown) => unknown) {
              return Promise.resolve(answer(filters)).then(resolve);
            },
          };
          return builder;
        },
      };
    },
  } as unknown as SupabaseClient;
  return { client, calls };
}

describe("countPendingOrders", () => {
  it("counts Pending orders with a head request", async () => {
    const { client, calls } = fakeClient(() => ({ count: 4, error: null }));
    expect(await countPendingOrders(client)).toBe(4);
    expect(calls[0]).toMatchObject({ table: "orders", options: { count: "exact", head: true }, filters: { status: "pending" } });
  });

  it("is null on an error and 0 on a missing count", async () => {
    expect(await countPendingOrders(fakeClient(() => ({ count: null, error: { code: "x" } })).client)).toBeNull();
    expect(await countPendingOrders(fakeClient(() => ({ count: null, error: null })).client)).toBe(0);
  });
});

describe("countSlipsToReview", () => {
  it("counts Pending orders with a submitted slip", async () => {
    const { client, calls } = fakeClient(() => ({ count: 2, error: null }));
    expect(await countSlipsToReview(client)).toBe(2);
    expect(calls[0].filters).toEqual({ status: "pending", payment_proof_status: "submitted" });
  });
});

describe("fetchNewOrderCounts", () => {
  it("returns both counts", async () => {
    const { client } = fakeClient((f) => ({ count: f.payment_proof_status ? 1 : 5, error: null }));
    expect(await fetchNewOrderCounts(client)).toEqual({ pending: 5, slips: 1 });
  });

  it("is null when either count fails", async () => {
    const { client } = fakeClient((f) => ({ count: 1, error: f.payment_proof_status ? { code: "x" } : null }));
    expect(await fetchNewOrderCounts(client)).toBeNull();
  });
});

describe("fetchOrdersDashboard", () => {
  const byStatus: Record<string, number> = { pending: 4, confirmed: 2, completed: 9 };

  it("counts every status once, in the order of ORDER_STATUSES, plus the slips", async () => {
    const { client, calls } = fakeClient((f) => ({
      count: f.payment_proof_status ? 3 : (byStatus[f.status] ?? 0),
      error: null,
    }));
    const result = await fetchOrdersDashboard(client);
    expect(result?.byStatus.map((s) => [s.value, s.count])).toEqual([
      ["pending", 4],
      ["confirmed", 2],
      ["processing", 0],
      ["ready", 0],
      ["dispatched", 0],
      ["completed", 9],
      ["cancelled", 0],
    ]);
    expect(result).toMatchObject({ pending: 4, slips: 3 });
    expect(calls).toHaveLength(8); // 7 statuses + slips
    expect(calls.every((c) => c.table === "orders")).toBe(true);
  });

  it("is null when any count fails", async () => {
    const { client } = fakeClient((f) => ({ count: 1, error: f.status === "ready" ? { code: "x" } : null }));
    expect(await fetchOrdersDashboard(client)).toBeNull();
  });
});

describe("wording", () => {
  it("summarises Pending orders", () => {
    expect(pendingSummary(0)).toBe("No new orders");
    expect(pendingSummary(1)).toBe("1 Pending order");
    expect(pendingSummary(3)).toBe("3 Pending orders");
  });

  it("summarises slips only when there are some", () => {
    expect(slipSummary(0)).toBeNull();
    expect(slipSummary(1)).toBe("1 payment slip to review");
    expect(slipSummary(2)).toBe("2 payment slips to review");
  });

  it("adds the count to the nav label", () => {
    expect(ordersNavLabel("Online orders", 3)).toBe("Online orders, 3 new");
    expect(ordersNavLabel("Online orders", 0)).toBe("Online orders");
    expect(ordersNavLabel("Online orders", null)).toBe("Online orders");
  });
});
