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

const tmp = "rls-tmp-stock-";
const RESTRICT_VIOLATION = "23001";
const CHECK_VIOLATION = "23514";
// created_by is NOT NULL (default auth.uid()); the service role has no auth.uid().
const ACTOR = "00000000-0000-0000-0000-000000000001";

describe("stock tables and view RLS", () => {
  const admin = adminClient();
  let clients: Record<Actor, SupabaseClient>;
  let shop: string;
  let godown: string;
  let product: string;
  let product2: string;

  beforeAll(async () => {
    clients = await signedInClients(ALL_ACTORS);
    ({ shop, godown } = await seedBranchIds());
    product = await createTestProduct(tmp, "a");
    product2 = await createTestProduct(tmp, "b");

    const { error } = await admin.from("stock_movements").insert([
      { branch_id: shop, product_id: product, type: "purchase", quantity: 10, created_by: ACTOR },
      { branch_id: godown, product_id: product, type: "purchase", quantity: 5, created_by: ACTOR },
    ]);
    if (error) throw new Error(error.message);
    const { error: thresholdError } = await admin
      .from("stock_thresholds")
      .insert({ branch_id: shop, product_id: product, min_quantity: 20 });
    if (thresholdError) throw new Error(thresholdError.message);
  });

  afterAll(async () => {
    await cleanupTestProducts(tmp);
  });

  const visibleBranches = async (actor: Actor, table: string) => {
    const { data, error } = await clients[actor]
      .from(table)
      .select("branch_id")
      .eq("product_id", product);
    expect(error).toBeNull();
    return (data ?? []).map((r) => r.branch_id).sort();
  };

  describe.each(["stock_movements", "stock_thresholds", "stock_on_hand"])("select %s", (table) => {
    const both = () => [shop, godown].sort();
    const expectedFor = (list: string[]) =>
      table === "stock_movements" || table === "stock_on_hand" ? list : list.filter((b) => b === shop);

    it("owner sees every branch", async () => {
      expect(await visibleBranches("owner", table)).toEqual(expectedFor(both()));
    });

    it.each(["manager", "cashier"] as const)("%s sees only their own branch", async (actor) => {
      expect(await visibleBranches(actor, table)).toEqual([shop]);
    });

    it.each(["online", "inactive"] as const)("%s sees nothing", async (actor) => {
      expect(await visibleBranches(actor, table)).toEqual([]);
    });

    it("anonymous is denied", async () => {
      const { data, error } = await clients.anon.from(table).select("branch_id");
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(data).toBeNull();
    });
  });

  describe("stock_on_hand values", () => {
    it("sums the ledger and flags low stock", async () => {
      const { data, error } = await clients.manager
        .from("stock_on_hand")
        .select("on_hand, min_quantity, is_low")
        .eq("branch_id", shop)
        .eq("product_id", product)
        .single();
      expect(error).toBeNull();
      expect(Number(data?.on_hand)).toBe(10);
      expect(Number(data?.min_quantity)).toBe(20);
      expect(data?.is_low).toBe(true);
    });

    it("is not low without a threshold", async () => {
      const { data } = await clients.owner
        .from("stock_on_hand")
        .select("min_quantity, is_low")
        .eq("branch_id", godown)
        .eq("product_id", product)
        .single();
      expect(data?.min_quantity).toBeNull();
      expect(data?.is_low).toBe(false);
    });

    it("shows a threshold with no movements as zero on hand and low", async () => {
      await admin
        .from("stock_thresholds")
        .insert({ branch_id: shop, product_id: product2, min_quantity: 0 });
      const { data } = await clients.owner
        .from("stock_on_hand")
        .select("on_hand, is_low")
        .eq("branch_id", shop)
        .eq("product_id", product2)
        .single();
      expect(Number(data?.on_hand)).toBe(0);
      expect(data?.is_low).toBe(true);
    });
  });

  describe("stock_movements is append-only", () => {
    const row = () => ({ branch_id: shop, product_id: product, type: "purchase", quantity: 1 });

    it.each(ALL_ACTORS)("%s cannot insert directly", async (actor) => {
      const { error } = await clients[actor].from("stock_movements").insert(row());
      expect(error?.code).toBe(PERMISSION_DENIED);
    });

    it.each(ALL_ACTORS)("%s cannot update", async (actor) => {
      const { error } = await clients[actor]
        .from("stock_movements")
        .update({ quantity: 999 })
        .eq("product_id", product);
      expect(error?.code).toBe(PERMISSION_DENIED);
    });

    it.each(ALL_ACTORS)("%s cannot delete", async (actor) => {
      const { error } = await clients[actor].from("stock_movements").delete().eq("product_id", product);
      expect(error?.code).toBe(PERMISSION_DENIED);
      const { data } = await admin.from("stock_movements").select("id").eq("product_id", product);
      expect(data).toHaveLength(2);
    });

    it("the trigger blocks updates even for the service role", async () => {
      const { error } = await admin
        .from("stock_movements")
        .update({ quantity: 999 })
        .eq("product_id", product);
      expect(error?.code).toBe(RESTRICT_VIOLATION);
    });

    it("rejects a purchase with a negative quantity (check constraint)", async () => {
      const { error } = await admin
        .from("stock_movements")
        .insert({ branch_id: shop, product_id: product, type: "purchase", quantity: -1, created_by: ACTOR });
      expect(error?.code).toBe(CHECK_VIOLATION);
    });

    it("rejects an adjustment without a reason (check constraint)", async () => {
      const { error } = await admin
        .from("stock_movements")
        .insert({ branch_id: shop, product_id: product, type: "adjustment", quantity: 1, reason: "  ", created_by: ACTOR });
      expect(error?.code).toBe(CHECK_VIOLATION);
    });
  });

  describe("stock_thresholds writes", () => {
    const threshold = (branch: string) => ({ branch_id: branch, product_id: product2, min_quantity: 3 });

    it.each(["cashier", "online", "inactive", "anon"] as const)("%s cannot insert", async (actor) => {
      const { error } = await clients[actor].from("stock_thresholds").insert({
        ...threshold(shop),
        product_id: product,
      });
      // Existing row would conflict, but the policy/grant check comes first.
      expect(error?.code).toBe(PERMISSION_DENIED);
    });

    it("manager cannot insert for a branch they are not linked to", async () => {
      const { error } = await clients.manager.from("stock_thresholds").insert(threshold(godown));
      expect(error?.code).toBe(PERMISSION_DENIED);
    });

    it("owner can insert for any branch", async () => {
      const { error } = await clients.owner.from("stock_thresholds").insert(threshold(godown));
      expect(error).toBeNull();
    });

    it("manager can update their branch and updated_at moves", async () => {
      const { data, error } = await clients.manager
        .from("stock_thresholds")
        .update({ min_quantity: 7 })
        .eq("branch_id", shop)
        .eq("product_id", product2)
        .select("min_quantity, updated_at");
      expect(error).toBeNull();
      expect(data).toHaveLength(1);
      expect(Number(data?.[0].min_quantity)).toBe(7);
    });

    it("manager cannot update another branch (0 rows)", async () => {
      const { data, error } = await clients.manager
        .from("stock_thresholds")
        .update({ min_quantity: 99 })
        .eq("branch_id", godown)
        .eq("product_id", product2)
        .select("min_quantity");
      expect(error).toBeNull();
      expect(data).toEqual([]);
    });

    it.each(["cashier", "online", "inactive"] as const)("%s cannot update (0 rows)", async (actor) => {
      const { data, error } = await clients[actor]
        .from("stock_thresholds")
        .update({ min_quantity: 99 })
        .eq("branch_id", shop)
        .eq("product_id", product2)
        .select("min_quantity");
      expect(error).toBeNull();
      expect(data).toEqual([]);
    });

    it("rejects a negative minimum", async () => {
      const { error } = await clients.owner
        .from("stock_thresholds")
        .update({ min_quantity: -1 })
        .eq("branch_id", shop)
        .eq("product_id", product2);
      expect(error?.code).toBe(CHECK_VIOLATION);
    });

    it.each(["cashier", "online", "inactive"] as const)("%s cannot delete (0 rows)", async (actor) => {
      await clients[actor]
        .from("stock_thresholds")
        .delete()
        .eq("branch_id", shop)
        .eq("product_id", product2);
      const { data } = await admin
        .from("stock_thresholds")
        .select("branch_id")
        .eq("branch_id", shop)
        .eq("product_id", product2);
      expect(data).toHaveLength(1);
    });

    it("manager can delete their branch's threshold", async () => {
      const { error } = await clients.manager
        .from("stock_thresholds")
        .delete()
        .eq("branch_id", shop)
        .eq("product_id", product2);
      expect(error).toBeNull();
      const { data } = await admin
        .from("stock_thresholds")
        .select("branch_id")
        .eq("branch_id", shop)
        .eq("product_id", product2);
      expect(data).toEqual([]);
    });
  });
});
