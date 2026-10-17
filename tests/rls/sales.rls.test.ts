import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adminClient,
  ALL_ACTORS,
  cleanupTestProducts,
  createTestProduct,
  PERMISSION_DENIED,
  seedBranchIds,
  signedInClients,
  type Actor,
} from "./helpers";

const tmp = "rls-tmp-sales-";
const RESTRICT_VIOLATION = "23001";
const CHECK_VIOLATION = "23514";
const UNIQUE_VIOLATION = "23505";
// created_by is NOT NULL (default auth.uid()); the service role has no auth.uid().
const ACTOR = "00000000-0000-0000-0000-000000000001";
// Rows here use an old year so they never touch the live invoice counters that
// create_invoice.rls.test.ts uses (the two files run in parallel).
const YEAR = 1990;

describe("invoice tables RLS", () => {
  const admin = adminClient();
  let clients: Record<Actor, SupabaseClient>;
  let shop: string;
  let godown: string;
  let product: string;
  let shopInvoice: string;
  let godownInvoice: string;
  let seq = 0;
  const stamp = Date.now();

  const invoiceRow = (branchId: string, overrides: Record<string, unknown> = {}) => {
    seq += 1;
    return {
      branch_id: branchId,
      number: `${tmp}${stamp}-${seq}`,
      year: YEAR,
      seq: seq + (stamp % 100000),
      subtotal_paisa: 1000,
      discount_paisa: 0,
      total_paisa: 1000,
      cash_received_paisa: 1000,
      created_by: ACTOR,
      ...overrides,
    };
  };

  const itemRow = (invoiceId: string, overrides: Record<string, unknown> = {}) => ({
    invoice_id: invoiceId,
    product_id: product,
    product_name: "Test item",
    unit: "kg",
    unit_price_paisa: 1000,
    quantity: 1,
    line_total_paisa: 1000,
    ...overrides,
  });

  const insertInvoice = async (branchId: string) => {
    const { data, error } = await admin
      .from("invoices")
      .insert(invoiceRow(branchId))
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    const { error: itemError } = await admin.from("invoice_items").insert(itemRow(data.id));
    if (itemError) throw new Error(itemError.message);
    return data.id as string;
  };

  beforeAll(async () => {
    clients = await signedInClients(ALL_ACTORS);
    ({ shop, godown } = await seedBranchIds());
    product = await createTestProduct(tmp, "a");
    shopInvoice = await insertInvoice(shop);
    godownInvoice = await insertInvoice(godown);
  });

  afterAll(async () => {
    await cleanupTestProducts(tmp);
    await admin.from("branches").delete().like("name", `${tmp}%`);
  });

  const visibleInvoices = async (actor: Actor) => {
    const { data, error } = await clients[actor]
      .from("invoices")
      .select("id")
      .in("id", [shopInvoice, godownInvoice]);
    expect(error).toBeNull();
    return (data ?? []).map((r) => r.id).sort();
  };

  const visibleItemInvoices = async (actor: Actor) => {
    const { data, error } = await clients[actor]
      .from("invoice_items")
      .select("invoice_id")
      .in("invoice_id", [shopInvoice, godownInvoice]);
    expect(error).toBeNull();
    return (data ?? []).map((r) => r.invoice_id).sort();
  };

  describe.each([
    ["invoices", visibleInvoices],
    ["invoice_items", visibleItemInvoices],
  ] as const)("select %s", (table, visible) => {
    it("owner sees every branch", async () => {
      expect(await visible("owner")).toEqual([shopInvoice, godownInvoice].sort());
    });

    it.each(["manager", "cashier"] as const)("%s sees only their own branch", async (actor) => {
      expect(await visible(actor)).toEqual([shopInvoice]);
    });

    it.each(["online", "inactive"] as const)("%s sees nothing", async (actor) => {
      expect(await visible(actor)).toEqual([]);
    });

    it("anonymous is denied", async () => {
      const { data, error } = await clients.anon.from(table).select("id");
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(data).toBeNull();
    });
  });

  describe("invoice_counters", () => {
    it.each(ALL_ACTORS)("%s cannot read the counters", async (actor) => {
      const { data, error } = await clients[actor].from("invoice_counters").select("last_seq");
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(data).toBeNull();
    });

    it.each(ALL_ACTORS)("%s cannot write the counters", async (actor) => {
      const { error } = await clients[actor]
        .from("invoice_counters")
        .insert({ branch_id: shop, year: YEAR, last_seq: 1 });
      expect(error?.code).toBe(PERMISSION_DENIED);
    });
  });

  describe("invoices are written only by create_invoice", () => {
    it.each(ALL_ACTORS)("%s cannot insert an invoice", async (actor) => {
      const { error } = await clients[actor].from("invoices").insert(invoiceRow(shop));
      expect(error?.code).toBe(PERMISSION_DENIED);
    });

    it.each(ALL_ACTORS)("%s cannot insert an invoice line", async (actor) => {
      const { error } = await clients[actor].from("invoice_items").insert(itemRow(shopInvoice));
      expect(error?.code).toBe(PERMISSION_DENIED);
    });

    it.each(ALL_ACTORS)("%s cannot update an invoice or a line", async (actor) => {
      const invoice = await clients[actor]
        .from("invoices")
        .update({ total_paisa: 1 })
        .eq("id", shopInvoice);
      expect(invoice.error?.code).toBe(PERMISSION_DENIED);
      const item = await clients[actor]
        .from("invoice_items")
        .update({ quantity: 99 })
        .eq("invoice_id", shopInvoice);
      expect(item.error?.code).toBe(PERMISSION_DENIED);
    });

    it.each(ALL_ACTORS)("%s cannot delete an invoice or a line", async (actor) => {
      const invoice = await clients[actor].from("invoices").delete().eq("id", shopInvoice);
      expect(invoice.error?.code).toBe(PERMISSION_DENIED);
      const item = await clients[actor].from("invoice_items").delete().eq("invoice_id", shopInvoice);
      expect(item.error?.code).toBe(PERMISSION_DENIED);

      const { data } = await admin.from("invoices").select("id").eq("id", shopInvoice);
      expect(data).toHaveLength(1);
    });

    it("the triggers block updates even for the service role", async () => {
      const invoice = await admin.from("invoices").update({ customer_name: "x" }).eq("id", shopInvoice);
      expect(invoice.error?.code).toBe(RESTRICT_VIOLATION);
      const item = await admin
        .from("invoice_items")
        .update({ product_name: "x" })
        .eq("invoice_id", shopInvoice);
      expect(item.error?.code).toBe(RESTRICT_VIOLATION);
    });
  });

  describe("table constraints (service role, so only the database rules apply)", () => {
    it.each([
      ["discount above the subtotal", { discount_paisa: 1500, total_paisa: -500 }],
      ["a total that is not subtotal minus discount", { discount_paisa: 100, total_paisa: 1000 }],
      ["cash below the total", { cash_received_paisa: 999 }],
      ["a negative amount", { subtotal_paisa: -1, total_paisa: -1, cash_received_paisa: 0 }],
    ])("rejects %s", async (_label, overrides) => {
      const { error } = await admin.from("invoices").insert(invoiceRow(shop, overrides));
      expect(error?.code).toBe(CHECK_VIOLATION);
    });

    it("rejects a second invoice with the same branch, year and sequence", async () => {
      const { data } = await admin
        .from("invoices")
        .select("seq")
        .eq("id", shopInvoice)
        .single();
      const { error } = await admin
        .from("invoices")
        .insert(invoiceRow(shop, { seq: data?.seq }));
      expect(error?.code).toBe(UNIQUE_VIOLATION);
    });

    it("rejects a duplicate invoice number", async () => {
      const { data } = await admin.from("invoices").select("number").eq("id", shopInvoice).single();
      const { error } = await admin
        .from("invoices")
        .insert(invoiceRow(shop, { number: data?.number }));
      expect(error?.code).toBe(UNIQUE_VIOLATION);
    });

    it.each([
      ["zero quantity", { quantity: 0 }],
      ["negative quantity", { quantity: -1 }],
      ["negative price", { unit_price_paisa: -1 }],
      ["negative line total", { line_total_paisa: -1 }],
    ])("rejects an invoice line with %s", async (_label, overrides) => {
      const { error } = await admin.from("invoice_items").insert(itemRow(shopInvoice, overrides));
      expect(error?.code).toBe(CHECK_VIOLATION);
    });
  });

  describe("branches.code", () => {
    const branch = (suffix: string, code: string) => ({
      name: `${tmp}${stamp}-${suffix}`,
      code,
      kind: "shop",
    });

    it.each(["a", "ab cd", "abcd", "AB-CD", "ABCDEFGHI"])("rejects the code %j", async (code) => {
      const { error } = await admin.from("branches").insert(branch(code, code));
      expect(error?.code).toBe(CHECK_VIOLATION);
    });

    it("rejects a duplicate code", async () => {
      const { data } = await admin.from("branches").select("code").eq("id", shop).single();
      const { error } = await admin.from("branches").insert(branch("dup", data?.code));
      expect(error?.code).toBe(UNIQUE_VIOLATION);
    });

    it("rejects a missing code", async () => {
      const { error } = await admin
        .from("branches")
        .insert({ name: `${tmp}${stamp}-none`, kind: "shop" });
      expect(error?.code).toBe("23502");
    });
  });
});
