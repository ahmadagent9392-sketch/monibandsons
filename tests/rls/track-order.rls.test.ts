import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  adminClient,
  ALL_ACTORS,
  cleanupTestOrders,
  cleanupTestProducts,
  createTestProduct,
  PERMISSION_DENIED,
  seedBranchIds,
  seedUserIds,
  signedInClients,
  SHOP_NAME,
  type Actor,
} from "./helpers";

// Customer order tracking (013): track_order(number, phone). Test products and
// orders carry the prefixes below and are removed in afterAll, and before the run
// in case an earlier run died. Order counter rows stay: numbers are never reused.

vi.setConfig({ testTimeout: 120_000 });

const tmp = "rls-tmp-track-";
const CUSTOMER = "rls-tmp-track-cust-";
const PHONE = "0300 1234567";
const CHECK_VIOLATION = "23514";
const NOT_FOUND = { code: CHECK_VIOLATION, message: "order:track_not_found" };
const RESULT_KEYS = [
  "created_at",
  "fulfilment",
  "history",
  "lines",
  "number",
  "payment_method",
  "payment_proof_status",
  "pickup_shop",
  "status",
  "total_paisa",
];

type Row = Record<string, unknown>;
type NewOrder = { id: string; number: string };
type Tracked = {
  number: string;
  status: string;
  fulfilment: string;
  payment_proof_status: string | null;
  pickup_shop: string | null;
  total_paisa: number;
  lines: Row[];
  history: { status: string; at: string }[];
};

describe("customer order tracking (013)", () => {
  const admin = adminClient();
  let clients: Record<Actor, SupabaseClient>;
  let shop: string;
  let owner: string;
  let pA: string;

  const newOrder = async (
    over: { fulfilment?: "pickup" | "delivery"; payment?: "cod" | "bank_transfer"; phone?: string } = {},
  ): Promise<NewOrder> => {
    const fulfilment = over.fulfilment ?? "pickup";
    const { data, error } = await admin.rpc("place_order", {
      p_customer: {
        name: `${CUSTOMER}${Date.now()}`,
        phone: over.phone ?? PHONE,
        email: "secret-email@example.com",
        note: "secret note",
        fulfilment,
        payment_method: over.payment ?? "cod",
        ...(fulfilment === "pickup"
          ? { branch_id: shop }
          : { delivery_address: "House 77 Secret Street, Lahore" }),
      },
      p_lines: [{ product_id: pA, quantity: 2 }],
    });
    expect(error).toBeNull();
    const row = (data as Row[])[0];
    return { id: row.order_id as string, number: row.order_number as string };
  };

  const move = async (order: NewOrder, to: string, reason: string | null = null, branch: string | null = null) => {
    const { error } = await clients.owner.rpc("change_order_status", {
      p_order_id: order.id,
      p_to: to,
      p_reason: reason,
      p_branch_id: branch,
    });
    expect(error).toBeNull();
  };

  // track_order is server-only (014 D1): the tracking action calls it with the secret
  // key, so the tests do the same. Other actors are refused in the first test.
  const track = (number: string | null, phone: string | null = PHONE) =>
    admin.rpc("track_order", { p_number: number, p_phone: phone });

  const found = async (order: NewOrder, phone: string | null = PHONE) => {
    const { data, error } = await track(order.number, phone);
    expect(error).toBeNull();
    return data as Tracked;
  };

  const cleanup = async () => {
    await cleanupTestOrders(CUSTOMER);
    await cleanupTestProducts(tmp);
  };

  beforeAll(async () => {
    await cleanup();
    clients = await signedInClients(ALL_ACTORS);
    ({ shop } = await seedBranchIds());
    owner = (await seedUserIds()).owner;
    pA = await createTestProduct(tmp, "a", true, 1500);
    const { error } = await admin
      .from("stock_movements")
      .insert({ branch_id: shop, product_id: pA, type: "purchase", quantity: 100, created_by: owner });
    if (error) throw new Error(error.message);
  });

  afterAll(async () => {
    await cleanup();
  });

  it("returns the order for the right number and phone (service role)", async () => {
    const order = await newOrder();
    expect(await found(order)).toMatchObject({
      number: order.number,
      status: "pending",
      fulfilment: "pickup",
      payment_proof_status: null,
      pickup_shop: SHOP_NAME,
      total_paisa: 3000,
    });
  });

  it.each(ALL_ACTORS)("%s cannot call it directly (server-only)", async (actor) => {
    const order = await newOrder();
    const { data, error } = await clients[actor].rpc("track_order", { p_number: order.number, p_phone: PHONE });
    expect(error?.code).toBe(PERMISSION_DENIED);
    expect(data).toBeNull();
  });

  it("matches the phone by its digits", async () => {
    const order = await newOrder();
    for (const phone of [PHONE, "0300-1234567", "03001234567", " 0300 123 4567 "]) {
      expect((await found(order, phone)).number).toBe(order.number);
    }
  });

  it("gives the same refusal for a wrong number, wrong phone, +92 form, empty phone and null input", async () => {
    const order = await newOrder();
    const misses: [string | null, string | null][] = [
      ["WEB-0000-000000", PHONE],
      [order.number, "0300 7654321"],
      [order.number, "+92 300 1234567"],
      [order.number, ""],
      [order.number, "abc"],
      [order.number, null],
      [null, PHONE],
      ["", PHONE],
      ["not a number", PHONE],
    ];
    for (const [number, phone] of misses) {
      const { data, error } = await track(number, phone);
      expect(data).toBeNull();
      expect(error).toMatchObject(NOT_FOUND);
    }
  });

  it("returns exactly the public fields and nothing about the customer", async () => {
    const order = await newOrder({ fulfilment: "delivery" });
    const result = await found(order);
    expect(Object.keys(result).sort()).toEqual(RESULT_KEYS);
    const text = JSON.stringify(result);
    for (const secret of ["secret-email", "secret note", "Secret Street", "1234567", CUSTOMER]) {
      expect(text).not.toContain(secret);
    }
    expect(Object.keys(result.lines[0]).sort()).toEqual(["line_total_paisa", "name", "quantity", "unit", "unit_price_paisa"]);
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]).toMatchObject({ quantity: 2, unit_price_paisa: 1500, line_total_paisa: 3000 });
  });

  it("lists the history oldest first, with status and time only, and never shows a reason or actor", async () => {
    const order = await newOrder({ fulfilment: "delivery" });
    expect((await found(order)).history.map((h) => h.status)).toEqual(["pending"]);

    await move(order, "confirmed", null, shop);
    await move(order, "processing");
    await move(order, "ready");
    await move(order, "dispatched");
    await move(order, "cancelled", "secret cancel reason");

    const result = await found(order);
    expect(result.status).toBe("cancelled");
    expect(result.history.map((h) => h.status)).toEqual([
      "pending",
      "confirmed",
      "processing",
      "ready",
      "dispatched",
      "cancelled",
    ]);
    const times = result.history.map((h) => Date.parse(h.at));
    expect(times).toEqual([...times].sort((a, b) => a - b));
    for (const entry of result.history) expect(Object.keys(entry).sort()).toEqual(["at", "status"]);
    expect(JSON.stringify(result)).not.toContain("secret cancel reason");
    expect(JSON.stringify(result)).not.toContain(owner);
  });

  it("names the shop for pickup and never a branch for delivery, even after Confirm", async () => {
    const pickup = await newOrder();
    expect((await found(pickup)).pickup_shop).toBe(SHOP_NAME);

    const delivery = await newOrder({ fulfilment: "delivery" });
    await move(delivery, "confirmed", null, shop);
    const result = await found(delivery);
    expect(result.status).toBe("confirmed");
    expect(result.pickup_shop).toBeNull();
    expect(JSON.stringify(result)).not.toContain(SHOP_NAME);
  });

  it("follows the slip flag of a bank-transfer order", async () => {
    const order = await newOrder({ payment: "bank_transfer" });
    expect((await found(order)).payment_proof_status).toBeNull();
    for (const status of ["submitted", "rejected", "approved"]) {
      const { error } = await admin.from("orders").update({ payment_proof_status: status }).eq("id", order.id);
      expect(error).toBeNull();
      expect((await found(order)).payment_proof_status).toBe(status);
    }
  });

  it("does not let anonymous read the order tables directly", async () => {
    const order = await newOrder();
    for (const table of ["orders", "order_items", "order_status_history"]) {
      const { data } = await clients.anon.from(table).select("*").limit(5);
      expect(data ?? []).toEqual([]);
    }
    expect(order.id).toBeTruthy();
  });
});
