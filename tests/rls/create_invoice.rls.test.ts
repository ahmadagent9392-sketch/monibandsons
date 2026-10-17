import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SEED_BRANCHES } from "../../scripts/seed-data";
import {
  adminClient,
  ALL_ACTORS,
  cleanupTestProducts,
  createTestProduct,
  PERMISSION_DENIED,
  seedBranchIds,
  seedUserIds,
  signedInClients,
  type Actor,
  type UserKey,
} from "./helpers";

const tmp = "rls-tmp-invoice-";
const CHECK_VIOLATION = "23514";
const SHOP_CODE = SEED_BRANCHES[0].code;
// created_by is NOT NULL (default auth.uid()); the service role has no auth.uid().
const ACTOR = "00000000-0000-0000-0000-000000000001";

type Options = {
  discount?: number | null;
  cash?: number | null;
  name?: string | null;
  phone?: string | null;
};

// The year create_invoice uses: the calendar year in Asia/Karachi.
const karachiYear = () =>
  Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Karachi", year: "numeric" }).format(new Date()));

describe("create_invoice", () => {
  const admin = adminClient();
  let clients: Record<Actor, SupabaseClient>;
  let userIds: Record<UserKey, string>;
  let shop: string;
  let godown: string;
  let pricey: string; // 1000 paisa
  let odd: string; // 333 paisa, to exercise rounding
  let inactiveProduct: string;

  const sell = (actor: Actor, branch: string, lines: unknown, o: Options = {}) =>
    clients[actor].rpc("create_invoice", {
      p_branch_id: branch,
      p_lines: lines,
      p_discount_paisa: o.discount === undefined ? 0 : o.discount,
      p_cash_received_paisa: o.cash === undefined ? 100000 : o.cash,
      p_customer_name: o.name ?? null,
      p_customer_phone: o.phone ?? null,
    });

  const onHand = async (branch: string, productId: string) => {
    const { data, error } = await admin
      .from("stock_movements")
      .select("quantity")
      .eq("branch_id", branch)
      .eq("product_id", productId);
    expect(error).toBeNull();
    return (data ?? []).reduce((sum, r) => sum + Number(r.quantity), 0);
  };

  const invoiceCount = async (branch: string) => {
    const { count, error } = await admin
      .from("invoices")
      .select("id", { count: "exact", head: true })
      .eq("branch_id", branch)
      .eq("year", karachiYear());
    expect(error).toBeNull();
    return count ?? 0;
  };

  const counter = async (branch: string) => {
    const { data } = await admin
      .from("invoice_counters")
      .select("last_seq")
      .eq("branch_id", branch)
      .eq("year", karachiYear())
      .maybeSingle();
    return data?.last_seq ?? 0;
  };

  const seqOf = (number: string) => Number(number.slice(-6));

  const resetCounters = async () => {
    await admin.from("invoice_counters").delete().in("branch_id", [shop, godown]);
  };

  const stock = async (branch: string, productId: string, quantity: number) => {
    const { error } = await admin
      .from("stock_movements")
      .insert({ branch_id: branch, product_id: productId, type: "purchase", quantity, created_by: ACTOR });
    if (error) throw new Error(error.message);
  };

  beforeAll(async () => {
    clients = await signedInClients(ALL_ACTORS);
    userIds = await seedUserIds();
    ({ shop, godown } = await seedBranchIds());
    // Leftovers of a crashed run, then a known counter state. Only this file
    // uses the live counters of the seed branches.
    await cleanupTestProducts(tmp);
    pricey = await createTestProduct(tmp, "pricey", true, 1000);
    odd = await createTestProduct(tmp, "odd", true, 333);
    inactiveProduct = await createTestProduct(tmp, "off", false, 1000);
    await resetCounters();
    await stock(shop, pricey, 100);
    await stock(shop, odd, 100);
    await stock(godown, pricey, 50);
  });

  afterAll(async () => {
    await cleanupTestProducts(tmp);
    await resetCounters();
  });

  describe("roles", () => {
    it.each(["owner", "manager", "cashier"] as const)("%s can sell at the shop", async (actor) => {
      const { data, error } = await sell(actor, shop, [{ product_id: pricey, quantity: "1" }]);
      expect(error).toBeNull();
      expect(data).toHaveLength(1);
      expect(data[0].invoice_id).toBeTruthy();
      expect(data[0].invoice_number).toMatch(/^[A-Z0-9]+-\d{4}-\d{6}$/);
    });

    it("records the caller as created_by", async () => {
      const { data } = await sell("cashier", shop, [{ product_id: pricey, quantity: "1" }]);
      const { data: row } = await admin
        .from("invoices")
        .select("created_by")
        .eq("id", data[0].invoice_id)
        .single();
      expect(row?.created_by).toBe(userIds.cashier);
    });

    it("manager cannot sell at a branch they are not linked to", async () => {
      const before = await invoiceCount(godown);
      const { error } = await sell("manager", godown, [{ product_id: pricey, quantity: "1" }]);
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(await invoiceCount(godown)).toBe(before);
    });

    it("cashier cannot sell at a branch they are not linked to", async () => {
      const { error } = await sell("cashier", godown, [{ product_id: pricey, quantity: "1" }]);
      expect(error?.code).toBe(PERMISSION_DENIED);
    });

    it.each(["online", "inactive", "anon"] as const)("%s cannot sell", async (actor) => {
      const before = await invoiceCount(shop);
      const stockBefore = await onHand(shop, pricey);
      const { error } = await sell(actor, shop, [{ product_id: pricey, quantity: "1" }]);
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(await invoiceCount(shop)).toBe(before);
      expect(await onHand(shop, pricey)).toBe(stockBefore);
    });
  });

  describe("shops only", () => {
    it("rejects a godown even for the owner, and writes nothing", async () => {
      const before = await onHand(godown, pricey);
      const { error } = await sell("owner", godown, [{ product_id: pricey, quantity: "1" }]);
      expect(error?.code).toBe(CHECK_VIOLATION);
      expect(await onHand(godown, pricey)).toBe(before);
      expect(await invoiceCount(godown)).toBe(0);
    });

    it("rejects an inactive shop, and writes nothing", async () => {
      const { data: branch, error: branchError } = await admin
        .from("branches")
        .insert({
          name: `${tmp}inactive-shop-${Date.now()}`,
          code: `X${Math.random().toString(36).slice(2, 7).toUpperCase().padEnd(5, "0")}`,
          kind: "shop",
          is_active: false,
        })
        .select("id")
        .single();
      expect(branchError).toBeNull();
      try {
        await stock(branch!.id, pricey, 5);
        const { error } = await sell("owner", branch!.id, [{ product_id: pricey, quantity: "1" }]);
        expect(error?.code).toBe(CHECK_VIOLATION);
        expect(await onHand(branch!.id, pricey)).toBe(5);
        expect(await invoiceCount(branch!.id)).toBe(0);
      } finally {
        await admin.from("stock_movements").delete().eq("branch_id", branch!.id);
        await admin.from("branches").delete().eq("id", branch!.id);
      }
    });

    it("rejects a branch that does not exist", async () => {
      const { error } = await sell("owner", "00000000-0000-0000-0000-0000000000ff", [
        { product_id: pricey, quantity: "1" },
      ]);
      expect(error?.code).toBe(CHECK_VIOLATION);
    });
  });

  describe("discount", () => {
    const lines = () => [{ product_id: pricey, quantity: "2" }]; // 2000 paisa

    it("cashier cannot give a discount, and nothing is written", async () => {
      const before = await invoiceCount(shop);
      const stockBefore = await onHand(shop, pricey);
      const { error } = await sell("cashier", shop, lines(), { discount: 100 });
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(await invoiceCount(shop)).toBe(before);
      expect(await onHand(shop, pricey)).toBe(stockBefore);
    });

    it("cashier can sell with a discount of 0 or none", async () => {
      expect((await sell("cashier", shop, lines(), { discount: 0 })).error).toBeNull();
      expect((await sell("cashier", shop, lines(), { discount: null })).error).toBeNull();
    });

    it.each(["manager", "owner"] as const)("%s can give a discount", async (actor) => {
      const { data, error } = await sell(actor, shop, lines(), { discount: 500, cash: 1500 });
      expect(error).toBeNull();
      const { data: row } = await admin
        .from("invoices")
        .select("subtotal_paisa, discount_paisa, total_paisa, cash_received_paisa")
        .eq("id", data[0].invoice_id)
        .single();
      expect(row).toEqual({
        subtotal_paisa: 2000,
        discount_paisa: 500,
        total_paisa: 1500,
        cash_received_paisa: 1500,
      });
    });

    it("allows a discount equal to the subtotal (free sale)", async () => {
      const { data, error } = await sell("manager", shop, lines(), { discount: 2000, cash: 0 });
      expect(error).toBeNull();
      const { data: row } = await admin
        .from("invoices")
        .select("total_paisa")
        .eq("id", data[0].invoice_id)
        .single();
      expect(row?.total_paisa).toBe(0);
    });

    it("rejects a discount above the subtotal", async () => {
      const { error } = await sell("manager", shop, lines(), { discount: 2001 });
      expect(error?.code).toBe(CHECK_VIOLATION);
    });

    it("rejects a negative discount", async () => {
      const { error } = await sell("owner", shop, lines(), { discount: -1 });
      expect(error?.code).toBe(CHECK_VIOLATION);
    });
  });

  describe("prices, totals and rounding", () => {
    it("takes the price from the database, ignoring anything the client sends", async () => {
      const { data, error } = await sell("cashier", shop, [
        { product_id: pricey, quantity: "1", unit_price_paisa: 1, price: 1, line_total_paisa: 1 },
      ]);
      expect(error).toBeNull();
      const { data: item } = await admin
        .from("invoice_items")
        .select("unit_price_paisa, line_total_paisa, product_name, unit")
        .eq("invoice_id", data[0].invoice_id)
        .single();
      expect(item).toMatchObject({ unit_price_paisa: 1000, line_total_paisa: 1000, unit: "kg" });
      expect(item?.product_name).toContain("pricey");
    });

    it("rounds a line half-up to 1 paisa: 1.5 x 333 = 499.5 -> 500", async () => {
      const { data, error } = await sell("cashier", shop, [{ product_id: odd, quantity: "1.5" }]);
      expect(error).toBeNull();
      const { data: item } = await admin
        .from("invoice_items")
        .select("line_total_paisa")
        .eq("invoice_id", data[0].invoice_id)
        .single();
      expect(item?.line_total_paisa).toBe(500);
    });

    it("rounds each line on its own and sums the rounded lines", async () => {
      // 0.001 x 333 = 0.333 -> 0 ; 0.003 x 333 = 0.999 -> 1 ; 2 x 1000 = 2000
      const { data, error } = await sell("cashier", shop, [
        { product_id: odd, quantity: "0.003" },
        { product_id: pricey, quantity: "2" },
      ]);
      expect(error).toBeNull();
      const { data: invoice } = await admin
        .from("invoices")
        .select("subtotal_paisa, total_paisa")
        .eq("id", data[0].invoice_id)
        .single();
      expect(invoice).toEqual({ subtotal_paisa: 2001, total_paisa: 2001 });
    });

    it("computes subtotal, discount and total from the lines", async () => {
      // pricey 2 = 2000 ; odd 1.5 = 500 ; subtotal 2500 ; discount 300 ; total 2200
      const { data, error } = await sell(
        "manager",
        shop,
        [
          { product_id: pricey, quantity: "2" },
          { product_id: odd, quantity: "1.5" },
        ],
        { discount: 300, cash: 3000, name: "  Ali  ", phone: " 0300-1234567 " },
      );
      expect(error).toBeNull();
      const { data: invoice } = await admin
        .from("invoices")
        .select("subtotal_paisa, discount_paisa, total_paisa, cash_received_paisa, customer_name, customer_phone")
        .eq("id", data[0].invoice_id)
        .single();
      expect(invoice).toEqual({
        subtotal_paisa: 2500,
        discount_paisa: 300,
        total_paisa: 2200,
        cash_received_paisa: 3000,
        customer_name: "Ali",
        customer_phone: "0300-1234567",
      });
      const { data: items } = await admin
        .from("invoice_items")
        .select("line_total_paisa")
        .eq("invoice_id", data[0].invoice_id);
      expect((items ?? []).reduce((s, i) => s + i.line_total_paisa, 0)).toBe(2500);
    });

    it("stores blank customer details as null", async () => {
      const { data } = await sell("cashier", shop, [{ product_id: pricey, quantity: "1" }], {
        name: "   ",
        phone: "",
      });
      const { data: invoice } = await admin
        .from("invoices")
        .select("customer_name, customer_phone")
        .eq("id", data[0].invoice_id)
        .single();
      expect(invoice).toEqual({ customer_name: null, customer_phone: null });
    });

    it("keeps the product name and price on the invoice if the product changes later", async () => {
      const { data } = await sell("cashier", shop, [{ product_id: odd, quantity: "1" }]);
      const { data: before } = await admin
        .from("invoice_items")
        .select("product_name, unit_price_paisa")
        .eq("invoice_id", data[0].invoice_id)
        .single();
      await admin.from("products").update({ retail_price_paisa: 999, name: `${tmp}renamed` }).eq("id", odd);
      const { data: after } = await admin
        .from("invoice_items")
        .select("product_name, unit_price_paisa")
        .eq("invoice_id", data[0].invoice_id)
        .single();
      expect(after).toEqual(before);
      expect(after?.unit_price_paisa).toBe(333);
      await admin.from("products").update({ retail_price_paisa: 333 }).eq("id", odd);
    });
  });

  describe("cash", () => {
    it("accepts cash above the total (change)", async () => {
      expect((await sell("cashier", shop, [{ product_id: pricey, quantity: "1" }], { cash: 5000 })).error).toBeNull();
    });

    it("accepts cash exactly equal to the total", async () => {
      expect((await sell("cashier", shop, [{ product_id: pricey, quantity: "1" }], { cash: 1000 })).error).toBeNull();
    });

    it.each([["below the total", 999], ["missing", null]])("rejects cash %s", async (_label, cash) => {
      const { error } = await sell("cashier", shop, [{ product_id: pricey, quantity: "1" }], { cash });
      expect(error?.code).toBe(CHECK_VIOLATION);
    });
  });

  describe("validation", () => {
    it.each([
      ["no lines", () => []],
      ["not an array", () => ({ product_id: pricey, quantity: "1" })],
      ["zero quantity", () => [{ product_id: pricey, quantity: "0" }]],
      ["negative quantity", () => [{ product_id: pricey, quantity: "-1" }]],
      ["four decimals", () => [{ product_id: pricey, quantity: "1.2345" }]],
      ["a huge quantity", () => [{ product_id: pricey, quantity: "1000000000" }]],
      [
        "the same product twice",
        () => [
          { product_id: pricey, quantity: "1" },
          { product_id: pricey, quantity: "2" },
        ],
      ],
      ["an inactive product", () => [{ product_id: inactiveProduct, quantity: "1" }]],
      ["an unknown product", () => [{ product_id: "00000000-0000-0000-0000-0000000000ff", quantity: "1" }]],
    ])("rejects %s and writes nothing", async (_label, makeLines) => {
      const before = await invoiceCount(shop);
      const counterBefore = await counter(shop);
      const { error } = await sell("owner", shop, makeLines());
      expect(error?.code).toBe(CHECK_VIOLATION);
      expect(await invoiceCount(shop)).toBe(before);
      expect(await counter(shop)).toBe(counterBefore);
    });

    it("rejects an over-long customer name", async () => {
      const { error } = await sell("owner", shop, [{ product_id: pricey, quantity: "1" }], {
        name: "x".repeat(101),
      });
      expect(error?.code).toBe(CHECK_VIOLATION);
    });
  });

  describe("stock", () => {
    it("writes one sale movement per line, negative, referenced by the invoice number", async () => {
      const beforePricey = await onHand(shop, pricey);
      const beforeOdd = await onHand(shop, odd);
      const { data, error } = await sell("cashier", shop, [
        { product_id: pricey, quantity: "3" },
        { product_id: odd, quantity: "1.25" },
      ]);
      expect(error).toBeNull();
      expect(await onHand(shop, pricey)).toBe(beforePricey - 3);
      expect(await onHand(shop, odd)).toBe(beforeOdd - 1.25);

      const { data: movements } = await admin
        .from("stock_movements")
        .select("product_id, type, quantity, reference, created_by")
        .eq("reference", data[0].invoice_number);
      expect(movements).toHaveLength(2);
      for (const m of movements ?? []) {
        expect(m.type).toBe("sale");
        expect(Number(m.quantity)).toBeLessThan(0);
        expect(m.created_by).toBe(userIds.cashier);
      }
    });

    it("rejects a sale that would take stock below zero: no invoice, no movement, no number used", async () => {
      const before = await invoiceCount(shop);
      const counterBefore = await counter(shop);
      const stockBefore = await onHand(shop, pricey);
      const { error } = await sell("owner", shop, [
        { product_id: odd, quantity: "1" },
        { product_id: pricey, quantity: "100000" },
      ]);
      expect(error?.code).toBe(CHECK_VIOLATION);
      expect(await invoiceCount(shop)).toBe(before);
      expect(await counter(shop)).toBe(counterBefore);
      expect(await onHand(shop, pricey)).toBe(stockBefore);
    });

    it("allows selling exactly all the stock, down to zero", async () => {
      const exact = await createTestProduct(tmp, "exact");
      await stock(shop, exact, 2.5);
      const { error } = await sell("cashier", shop, [{ product_id: exact, quantity: "2.5" }]);
      expect(error).toBeNull();
      expect(await onHand(shop, exact)).toBe(0);
      const again = await sell("cashier", shop, [{ product_id: exact, quantity: "0.001" }]);
      expect(again.error?.code).toBe(CHECK_VIOLATION);
    });

    it("sells from the shop's own stock, not the godown's", async () => {
      const shopOnly = await createTestProduct(tmp, "godown-only");
      await stock(godown, shopOnly, 10);
      const { error } = await sell("owner", shop, [{ product_id: shopOnly, quantity: "1" }]);
      expect(error?.code).toBe(CHECK_VIOLATION);
      expect(await onHand(godown, shopOnly)).toBe(10);
    });
  });

  describe("numbering", () => {
    it("uses <BRANCHCODE>-<YYYY>-<NNNNNN> with the Karachi year", async () => {
      const { data } = await sell("cashier", shop, [{ product_id: pricey, quantity: "1" }]);
      expect(data[0].invoice_number).toMatch(
        new RegExp(`^${SHOP_CODE}-${karachiYear()}-\\d{6}$`),
      );
    });

    it("counts up by one for each sale", async () => {
      const first = await sell("cashier", shop, [{ product_id: pricey, quantity: "1" }]);
      const second = await sell("manager", shop, [{ product_id: pricey, quantity: "1" }]);
      expect(seqOf(second.data[0].invoice_number)).toBe(seqOf(first.data[0].invoice_number) + 1);
    });

    it("a rejected sale does not use up a number", async () => {
      const first = await sell("cashier", shop, [{ product_id: pricey, quantity: "1" }]);
      await sell("cashier", shop, [{ product_id: pricey, quantity: "100000" }]); // below zero
      await sell("cashier", shop, [{ product_id: pricey, quantity: "1" }], { cash: 1 }); // cash too low
      const next = await sell("cashier", shop, [{ product_id: pricey, quantity: "1" }]);
      expect(seqOf(next.data[0].invoice_number)).toBe(seqOf(first.data[0].invoice_number) + 1);
    });

    it("the stored seq and year match the number, and the counter is the last seq", async () => {
      const { data } = await sell("cashier", shop, [{ product_id: pricey, quantity: "1" }]);
      const { data: row } = await admin
        .from("invoices")
        .select("seq, year, number")
        .eq("id", data[0].invoice_id)
        .single();
      expect(row?.year).toBe(karachiYear());
      expect(row?.seq).toBe(seqOf(data[0].invoice_number));
      expect(await counter(shop)).toBe(row?.seq);
    });

    it("sales at the same moment get different, gap-free numbers", async () => {
      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          sell("cashier", shop, [{ product_id: pricey, quantity: "1" }]),
        ),
      );
      for (const r of results) expect(r.error).toBeNull();
      const seqs = results.map((r) => seqOf(r.data[0].invoice_number)).sort((a, b) => a - b);
      expect(new Set(seqs).size).toBe(5);
      expect(seqs[4] - seqs[0]).toBe(4);
    });

    it("concurrent sales of one product cannot oversell it", async () => {
      const scarce = await createTestProduct(tmp, "scarce");
      await stock(shop, scarce, 3);
      const results = await Promise.all(
        Array.from({ length: 6 }, () =>
          sell("cashier", shop, [{ product_id: scarce, quantity: "1" }]),
        ),
      );
      expect(results.filter((r) => !r.error)).toHaveLength(3);
      expect(results.filter((r) => r.error?.code === CHECK_VIOLATION)).toHaveLength(3);
      expect(await onHand(shop, scarce)).toBe(0);
    });
  });

  describe("what the caller can read back", () => {
    it("the cashier who sold can read the invoice and its lines", async () => {
      const { data } = await sell("cashier", shop, [{ product_id: pricey, quantity: "1" }]);
      const invoice = await clients.cashier
        .from("invoices")
        .select("number")
        .eq("id", data[0].invoice_id)
        .single();
      expect(invoice.data?.number).toBe(data[0].invoice_number);
      const items = await clients.cashier
        .from("invoice_items")
        .select("id")
        .eq("invoice_id", data[0].invoice_id);
      expect(items.data).toHaveLength(1);
    });
  });
});
