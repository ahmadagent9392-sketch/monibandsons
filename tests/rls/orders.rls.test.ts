import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adminClient,
  ALL_ACTORS,
  cleanupTestOrders,
  cleanupTestProducts,
  createTestProduct,
  PERMISSION_DENIED,
  seedBranchIds,
  signedInClients,
  type Actor,
} from "./helpers";

// Cart and order form (009): place_order, catalog_cart, site_pickup_shops and
// the read-only order tables. Test products, branches and orders carry the
// prefixes below and are removed in afterAll (and before the run, in case an
// earlier run died). Counter rows stay: order numbers are never reused.

const tmp = "rls-tmp-orders-";
const CUSTOMER = "rls-tmp-order-";
const CHECK_VIOLATION = "23514";
// created_by is NOT NULL (default auth.uid()); the service role has no auth.uid().
const ACTOR = "00000000-0000-0000-0000-000000000001";
const NUMBER_RE = /^WEB-\d{4}-\d{6}$/;

type Row = Record<string, unknown>;
type Line = Record<string, unknown>;

describe("orders (009)", () => {
  const admin = adminClient();
  let clients: Record<Actor, SupabaseClient>;
  let shop: string; // seed shop; the manager is linked to it
  let godown: string;
  let otherShop: string; // active shop the manager is NOT linked to
  let closedShop: string; // inactive shop
  let inStock: string; // 1234 paisa, stock at the seed shop
  let inStock2: string; // 500 paisa, stock at the other shop
  let noStock: string;
  let inactive: string;
  let hiddenCategory: string;

  // Orders placed in beforeAll, for the read tests.
  let pickupHome: string; // pickup at the seed shop
  let pickupOther: string; // pickup at the other shop
  let delivery: string; // delivery, no branch

  const customer = (over: Row = {}): Row => ({
    name: `${CUSTOMER}${Date.now()}`,
    phone: "0300 1234567",
    email: "",
    fulfilment: "delivery",
    delivery_address: "House 1, Street 2, Lahore",
    payment_method: "cod",
    note: "",
    ...over,
  });

  // place_order is server-only (014 D1): the website's server action calls it with
  // the secret key, so the tests do the same. Other actors are refused below.
  const place = (c: unknown, lines: unknown) => admin.rpc("place_order", { p_customer: c, p_lines: lines });

  const placed = async (c: Row, lines: Line[]) => {
    const { data, error } = await place(c, lines);
    expect(error).toBeNull();
    const rows = data as Row[];
    expect(rows).toHaveLength(1);
    return rows[0] as { order_id: string; order_number: string; order_total_paisa: number };
  };

  const move = async (branch: string, product: string, quantity: number) => {
    const { error } = await admin
      .from("stock_movements")
      .insert({ branch_id: branch, product_id: product, type: "purchase", quantity, created_by: ACTOR });
    if (error) throw new Error(error.message);
  };

  const makeBranch = async (label: string, isActive: boolean) => {
    const { data, error } = await admin
      .from("branches")
      .insert({
        name: `${tmp}branch-${label}-${Date.now()}`,
        code: `T${Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, "0")}`,
        kind: "shop",
        is_active: isActive,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return data.id as string;
  };

  const testOrderCount = async () => {
    const { count, error } = await admin
      .from("orders")
      .select("id", { count: "exact", head: true })
      .like("customer_name", `${CUSTOMER}%`);
    if (error) throw new Error(error.message);
    return count ?? 0;
  };

  const lastSeq = async () => {
    const { data } = await admin.from("order_counters").select("year, last_seq");
    return Object.fromEntries((data ?? []).map((r) => [r.year, r.last_seq]));
  };

  const cleanup = async () => {
    await cleanupTestOrders(CUSTOMER);
    await cleanupTestProducts(tmp);
    await admin.from("branches").delete().like("name", `${tmp}%`);
  };

  beforeAll(async () => {
    await cleanup();
    clients = await signedInClients(ALL_ACTORS);
    ({ shop, godown } = await seedBranchIds());
    otherShop = await makeBranch("other", true);
    closedShop = await makeBranch("closed", false);

    inStock = await createTestProduct(tmp, "instock", true, 1234);
    inStock2 = await createTestProduct(tmp, "instock2", true, 500);
    noStock = await createTestProduct(tmp, "nostock");
    inactive = await createTestProduct(tmp, "inactive", false);
    hiddenCategory = await createTestProduct(tmp, "hiddencat");
    await move(shop, inStock, 10);
    await move(otherShop, inStock2, 10);
    await move(shop, inactive, 10);
    await move(shop, hiddenCategory, 10);
    const { data: hc } = await admin.from("products").select("category_id").eq("id", hiddenCategory).single();
    const { error: catError } = await admin
      .from("categories")
      .update({ is_active: false })
      .eq("id", hc!.category_id);
    if (catError) throw new Error(catError.message);

    pickupHome = (
      await placed(customer({ fulfilment: "pickup", branch_id: shop }), [
        { product_id: inStock, quantity: 1 },
      ])
    ).order_id;
    pickupOther = (
      await placed(customer({ fulfilment: "pickup", branch_id: otherShop, payment_method: "bank_transfer" }), [
        { product_id: inStock2, quantity: 2 },
      ])
    ).order_id;
    delivery = (await placed(customer(), [{ product_id: inStock, quantity: 1 }])).order_id;
  });

  afterAll(async () => {
    await cleanup();
  });

  describe("place_order", () => {
    it.each(ALL_ACTORS)("%s cannot call place_order directly", async (actor) => {
      const { data, error } = await clients[actor].rpc("place_order", {
        p_customer: customer(),
        p_lines: [{ product_id: inStock, quantity: 1 }],
      });
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(data).toBeNull();
    });

    it("the service role can place an order", async () => {
      const result = await placed(customer({ payment_method: "bank_transfer" }), [
        { product_id: inStock, quantity: 2 },
        { product_id: inStock2, quantity: 3 },
      ]);
      expect(result.order_number).toMatch(NUMBER_RE);
      expect(result.order_total_paisa).toBe(1234 * 2 + 500 * 3);
    });

    it("stores the order as typed, with database prices, snapshots and one history row", async () => {
      const result = await placed(
        {
          ...customer({
            name: `  ${CUSTOMER}stored\t`,
            phone: " +92 300-1234567 ",
            email: "  a@b.pk ",
            fulfilment: "pickup",
            branch_id: shop,
            delivery_address: "kept only for delivery",
            payment_method: "bank_transfer",
            note: "  call first \n",
          }),
          // Fields the function must ignore.
          total_paisa: 1,
          status: "completed",
        },
        [{ product_id: inStock, quantity: 3, unit_price_paisa: 1, line_total_paisa: 1, product_name: "fake" }],
      );
      expect(result.order_total_paisa).toBe(1234 * 3);

      const { data: order } = await admin.from("orders").select("*").eq("id", result.order_id).single();
      expect(order).toMatchObject({
        number: result.order_number,
        status: "pending",
        fulfilment: "pickup",
        payment_method: "bank_transfer",
        branch_id: shop,
        customer_name: `${CUSTOMER}stored`,
        customer_phone: "+92 300-1234567",
        customer_email: "a@b.pk",
        delivery_address: null,
        note: "call first",
        total_paisa: 1234 * 3,
      });
      const karachiYear = Number(
        new Intl.DateTimeFormat("en", { timeZone: "Asia/Karachi", year: "numeric" }).format(new Date()),
      );
      expect(order!.year).toBe(karachiYear);
      expect(result.order_number).toBe(`WEB-${karachiYear}-${String(order!.seq).padStart(6, "0")}`);

      const { data: product } = await admin.from("products").select("name, unit").eq("id", inStock).single();
      const { data: items } = await admin.from("order_items").select("*").eq("order_id", result.order_id);
      expect(items).toHaveLength(1);
      expect(items![0]).toMatchObject({
        product_id: inStock,
        product_name: product!.name,
        unit: product!.unit,
        unit_price_paisa: 1234,
        quantity: 3,
        line_total_paisa: 1234 * 3,
      });

      const { data: history } = await admin
        .from("order_status_history")
        .select("from_status, to_status, changed_by, reason")
        .eq("order_id", result.order_id);
      expect(history).toEqual([{ from_status: null, to_status: "pending", changed_by: null, reason: null }]);
    });

    it("keeps a delivery address and no branch for delivery, and empty optional fields as null", async () => {
      const result = await placed(customer({ branch_id: shop, email: " ", note: "\n" }), [
        { product_id: inStock, quantity: 1 },
      ]);
      const { data: order } = await admin.from("orders").select("*").eq("id", result.order_id).single();
      expect(order).toMatchObject({
        fulfilment: "delivery",
        branch_id: null,
        delivery_address: "House 1, Street 2, Lahore",
        customer_email: null,
        note: null,
      });
    });

    it("accepts every field at its upper limit and 30 lines of 999", async () => {
      // 28 more in-stock products, in three batch inserts (one by one is too slow).
      const stamp = Date.now();
      const { data: cat, error: catError } = await admin
        .from("categories")
        .insert({ name: `${tmp}cat-bulk-${stamp}` })
        .select("id")
        .single();
      if (catError) throw new Error(catError.message);
      const { data: bulk, error: bulkError } = await admin
        .from("products")
        .insert(
          Array.from({ length: 28 }, (_, i) => ({
            name: `${tmp}prod-bulk${i}-${stamp}`,
            category_id: cat.id,
            unit: "pcs",
            retail_price_paisa: 1,
          })),
        )
        .select("id");
      if (bulkError) throw new Error(bulkError.message);
      const { error: stockError } = await admin.from("stock_movements").insert(
        bulk.map((p) => ({ branch_id: shop, product_id: p.id, type: "purchase", quantity: 1, created_by: ACTOR })),
      );
      if (stockError) throw new Error(stockError.message);
      const lineIds = [inStock, inStock2, ...bulk.map((p) => p.id as string)];
      const result = await placed(
        customer({
          name: `${CUSTOMER}${"n".repeat(100 - CUSTOMER.length)}`,
          phone: "1".repeat(20),
          email: `${"e".repeat(194)}@b.com`,
          delivery_address: "a".repeat(500),
          note: "n".repeat(500),
        }),
        lineIds.map((id) => ({ product_id: id, quantity: 999 })),
      );
      expect(result.order_total_paisa).toBe(999 * (1234 + 500 + 28));
      const { count } = await admin
        .from("order_items")
        .select("id", { count: "exact", head: true })
        .eq("order_id", result.order_id);
      expect(count).toBe(30);
    });

    it("numbers orders one after another, and a refused order uses no number", async () => {
      const first = await placed(customer(), [{ product_id: inStock, quantity: 1 }]);
      const refused = await place(customer(), [{ product_id: noStock, quantity: 1 }]);
      expect(refused.error?.code).toBe(CHECK_VIOLATION);
      const second = await placed(customer(), [{ product_id: inStock, quantity: 1 }]);
      const seq = (n: string) => Number(n.slice(-6));
      expect(seq(second.order_number)).toBe(seq(first.order_number) + 1);
    });

    const uuid = () => crypto.randomUUID();
    const ok = (): Line[] => [{ product_id: inStock, quantity: 1 }];
    const refusals: [string, () => [unknown, unknown], string][] = [
      ["no customer", () => [null, ok()], "bad_request"],
      ["customer not an object", () => [["x"], ok()], "bad_request"],
      ["empty name", () => [customer({ name: "  " }), ok()], "bad_name"],
      ["name of 101", () => [customer({ name: "n".repeat(101) }), ok()], "bad_name"],
      ["phone of 6", () => [customer({ phone: "123456" }), ok()], "bad_phone"],
      ["phone of 21", () => [customer({ phone: "1".repeat(21) }), ok()], "bad_phone"],
      ["phone with letters", () => [customer({ phone: "0300 12345a7" }), ok()], "bad_phone"],
      ["missing phone", () => [customer({ phone: undefined }), ok()], "bad_phone"],
      ["email without dot", () => [customer({ email: "a@b" }), ok()], "bad_email"],
      ["email of 201", () => [customer({ email: `${"e".repeat(195)}@b.com` }), ok()], "bad_email"],
      ["note of 501", () => [customer({ note: "n".repeat(501) }), ok()], "bad_note"],
      ["unknown payment", () => [customer({ payment_method: "card" }), ok()], "bad_payment"],
      ["missing payment", () => [customer({ payment_method: undefined }), ok()], "bad_payment"],
      ["unknown fulfilment", () => [customer({ fulfilment: "ship" }), ok()], "bad_fulfilment"],
      ["pickup without shop", () => [customer({ fulfilment: "pickup" }), ok()], "bad_shop"],
      ["pickup at a godown", () => [customer({ fulfilment: "pickup", branch_id: godown }), ok()], "bad_shop"],
      ["pickup at an inactive shop", () => [customer({ fulfilment: "pickup", branch_id: closedShop }), ok()], "bad_shop"],
      ["pickup at an unknown branch", () => [customer({ fulfilment: "pickup", branch_id: uuid() }), ok()], "bad_shop"],
      ["pickup with a bad branch id", () => [customer({ fulfilment: "pickup", branch_id: "shop-1" }), ok()], "bad_shop"],
      ["delivery without address", () => [customer({ delivery_address: undefined }), ok()], "bad_address"],
      ["delivery with a blank address", () => [customer({ delivery_address: " \n\t" }), ok()], "bad_address"],
      ["address of 501", () => [customer({ delivery_address: "a".repeat(501) }), ok()], "bad_address"],
      ["no lines", () => [customer(), []], "empty_cart"],
      ["lines null", () => [customer(), null], "empty_cart"],
      ["lines not an array", () => [customer(), { product_id: inStock, quantity: 1 }], "empty_cart"],
      [
        "31 lines",
        () => [customer(), Array.from({ length: 31 }, () => ({ product_id: uuid(), quantity: 1 }))],
        "too_many_lines",
      ],
      ["quantity 0", () => [customer(), [{ product_id: inStock, quantity: 0 }]], "bad_line"],
      ["quantity 1000", () => [customer(), [{ product_id: inStock, quantity: 1000 }]], "bad_line"],
      ["quantity -1", () => [customer(), [{ product_id: inStock, quantity: -1 }]], "bad_line"],
      ["quantity 1.5", () => [customer(), [{ product_id: inStock, quantity: 1.5 }]], "bad_line"],
      ["quantity as text", () => [customer(), [{ product_id: inStock, quantity: "2" }]], "bad_line"],
      ["missing quantity", () => [customer(), [{ product_id: inStock }]], "bad_line"],
      ["missing product id", () => [customer(), [{ quantity: 1 }]], "bad_line"],
      ["product id a number", () => [customer(), [{ product_id: 123, quantity: 1 }]], "bad_line"],
      ["product id not a uuid", () => [customer(), [{ product_id: "abc", quantity: 1 }]], "bad_line"],
      ["line not an object", () => [customer(), [inStock]], "bad_line"],
      [
        "same product twice",
        () => [customer(), [{ product_id: inStock, quantity: 1 }, { product_id: inStock, quantity: 2 }]],
        "duplicate_product",
      ],
      [
        "same product twice, different case",
        () => [
          customer(),
          [
            { product_id: inStock, quantity: 1 },
            { product_id: inStock.toUpperCase(), quantity: 1 },
          ],
        ],
        "duplicate_product",
      ],
    ];

    it.each(refusals)("refuses %s and saves nothing", async (_label, args, code) => {
      const [c, lines] = args();
      const before = await testOrderCount();
      const seqBefore = await lastSeq();
      const { data, error } = await place(c, lines);
      expect(data).toBeNull();
      expect(error?.code).toBe(CHECK_VIOLATION);
      expect(error?.message).toBe(`order:${code}`);
      expect(await testOrderCount()).toBe(before);
      expect(await lastSeq()).toEqual(seqBefore);
    });

    const productRefusals: [string, () => string, string][] = [
      ["an inactive product", () => inactive, "product_unavailable"],
      ["a product in an inactive category", () => hiddenCategory, "product_unavailable"],
      ["an unknown product", () => "00000000-0000-4000-8000-000000000009", "product_unavailable"],
      ["an out-of-stock product", () => noStock, "out_of_stock"],
    ];

    it.each(productRefusals)("refuses %s, names it, and saves nothing", async (_label, id, code) => {
      const before = await testOrderCount();
      const seqBefore = await lastSeq();
      // A good line first: the whole order is refused, not just the bad line.
      const { data, error } = await place(customer(), [
        { product_id: inStock, quantity: 1 },
        { product_id: id(), quantity: 1 },
      ]);
      expect(data).toBeNull();
      expect(error?.code).toBe(CHECK_VIOLATION);
      expect(error?.message).toBe(`order:${code}`);
      expect(error?.details).toBe(id());
      expect(await testOrderCount()).toBe(before);
      expect(await lastSeq()).toEqual(seqBefore);
    });
  });

  describe("reading orders (009 P8)", () => {
    const visible: Record<Actor, ("home" | "other" | "delivery")[]> = {
      owner: ["home", "other", "delivery"],
      online: ["home", "other", "delivery"],
      manager: ["home", "delivery"],
      cashier: [],
      inactive: [],
      anon: [],
    };
    const ids = () => ({ home: pickupHome, other: pickupOther, delivery });

    it.each(ALL_ACTORS)("%s sees exactly the allowed orders, lines and history", async (actor) => {
      const all = ids();
      const wanted = visible[actor].map((k) => all[k]).sort();
      const orderIds = Object.values(all);

      for (const table of ["orders", "order_items", "order_status_history"] as const) {
        const column = table === "orders" ? "id" : "order_id";
        const { data, error } = await clients[actor].from(table).select(column).in(column, orderIds);
        if (actor === "anon") {
          expect(error?.code).toBe(PERMISSION_DENIED);
          continue;
        }
        expect(error).toBeNull();
        const seen = [...new Set(((data as Row[]) ?? []).map((r) => String(r[column])))].sort();
        expect(seen, table).toEqual(wanted);
      }
    });

    it.each(ALL_ACTORS)("%s cannot read the order counter", async (actor) => {
      const { error } = await clients[actor].from("order_counters").select("year");
      expect(error?.code).toBe(PERMISSION_DENIED);
    });
  });

  describe("nobody writes the order tables directly", () => {
    it.each(ALL_ACTORS)("%s cannot insert, update or delete", async (actor) => {
      const c = clients[actor];
      const orderInsert = await c.from("orders").insert({
        number: "WEB-1999-000001",
        year: 1999,
        seq: 1,
        fulfilment: "delivery",
        payment_method: "cod",
        customer_name: `${CUSTOMER}direct`,
        customer_phone: "0300 1234567",
        delivery_address: "x",
        total_paisa: 0,
      });
      expect(orderInsert.error?.code).toBe(PERMISSION_DENIED);

      const itemInsert = await c.from("order_items").insert({
        order_id: delivery,
        product_id: inStock2,
        product_name: "x",
        unit: "kg",
        unit_price_paisa: 0,
        quantity: 1,
        line_total_paisa: 0,
      });
      expect(itemInsert.error?.code).toBe(PERMISSION_DENIED);

      const historyInsert = await c
        .from("order_status_history")
        .insert({ order_id: delivery, from_status: "pending", to_status: "completed" });
      expect(historyInsert.error?.code).toBe(PERMISSION_DENIED);

      const counterInsert = await c.from("order_counters").insert({ year: 1999, last_seq: 1 });
      expect(counterInsert.error?.code).toBe(PERMISSION_DENIED);

      const update = await c.from("orders").update({ status: "completed", total_paisa: 0 }).eq("id", delivery);
      expect(update.error?.code).toBe(PERMISSION_DENIED);
      const itemUpdate = await c.from("order_items").update({ quantity: 999 }).eq("order_id", delivery);
      expect(itemUpdate.error?.code).toBe(PERMISSION_DENIED);
      const counterUpdate = await c.from("order_counters").update({ last_seq: 0 }).gte("year", 0);
      expect(counterUpdate.error?.code).toBe(PERMISSION_DENIED);

      for (const table of ["order_items", "order_status_history"] as const) {
        const del = await c.from(table).delete().eq("order_id", delivery);
        expect(del.error?.code, table).toBe(PERMISSION_DENIED);
      }
      const orderDelete = await c.from("orders").delete().eq("id", delivery);
      expect(orderDelete.error?.code).toBe(PERMISSION_DENIED);

      // Still there, unchanged.
      const { data: order } = await admin.from("orders").select("status, total_paisa").eq("id", delivery).single();
      expect(order).toEqual({ status: "pending", total_paisa: 1234 });
      const { count: items } = await admin
        .from("order_items")
        .select("id", { count: "exact", head: true })
        .eq("order_id", delivery);
      expect(items).toBe(1);
      const { count: history } = await admin
        .from("order_status_history")
        .select("id", { count: "exact", head: true })
        .eq("order_id", delivery);
      expect(history).toBe(1);
      const { count: direct } = await admin
        .from("order_counters")
        .select("year", { count: "exact", head: true })
        .eq("year", 1999);
      expect(direct).toBe(0);
    });
  });

  describe("site_pickup_shops", () => {
    it.each(ALL_ACTORS)("%s gets active shops only, with id, name and address", async (actor) => {
      const { data, error } = await clients[actor].rpc("site_pickup_shops");
      expect(error).toBeNull();
      const rows = data as Row[];
      const shopIds = rows.map((r) => r.id);
      expect(shopIds).toContain(shop);
      expect(shopIds).toContain(otherShop);
      expect(shopIds).not.toContain(godown);
      expect(shopIds).not.toContain(closedShop);
      for (const row of rows) expect(Object.keys(row).sort()).toEqual(["address", "id", "name"]);
    });
  });

  describe("catalog_cart", () => {
    it.each(ALL_ACTORS)("%s gets fresh card data for visible products only", async (actor) => {
      const unknown = "00000000-0000-4000-8000-000000000009";
      const { data, error } = await clients[actor].rpc("catalog_cart", {
        p_ids: [inStock, noStock, inactive, hiddenCategory, unknown],
      });
      expect(error).toBeNull();
      const rows = data as Row[];
      const byId = new Map(rows.map((r) => [r.id, r]));
      expect([...byId.keys()].sort()).toEqual([inStock, noStock].sort());
      expect(byId.get(inStock)).toMatchObject({ retail_price_paisa: 1234, in_stock: true });
      expect(byId.get(noStock)).toMatchObject({ in_stock: false });
      for (const row of rows) {
        expect(Object.keys(row).sort()).toEqual(
          ["id", "image_path", "in_stock", "name", "retail_price_paisa", "slug", "unit"].sort(),
        );
      }
    });

    it("takes 30 ids and refuses 31 or none given", async () => {
      const thirty = Array.from({ length: 30 }, () => crypto.randomUUID());
      const okCall = await clients.anon.rpc("catalog_cart", { p_ids: thirty });
      expect(okCall.error).toBeNull();
      expect(okCall.data).toEqual([]);

      const tooMany = await clients.anon.rpc("catalog_cart", { p_ids: [...thirty, crypto.randomUUID()] });
      expect(tooMany.error?.code).toBe(CHECK_VIOLATION);
      expect(tooMany.error?.message).toBe("order:too_many_lines");

      const none = await clients.anon.rpc("catalog_cart", { p_ids: null });
      expect(none.error?.code).toBe(CHECK_VIOLATION);
    });
  });

  describe("anonymous still gets nothing from the tables", () => {
    it.each(["orders", "order_items", "order_status_history", "order_counters", "products", "branches"])(
      "%s",
      async (table) => {
        const { data, error } = await clients.anon.from(table).select("*").limit(1);
        // Either the grant is revoked (42501) or RLS returns no rows.
        if (error) expect(error.code).toBe(PERMISSION_DENIED);
        else expect(data).toEqual([]);
      },
    );
  });
});
