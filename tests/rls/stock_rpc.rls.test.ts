import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

const tmp = "rls-tmp-stockrpc-";
const CHECK_VIOLATION = "23514";

describe("record_purchase and record_adjustment", () => {
  const admin = adminClient();
  let clients: Record<Actor, SupabaseClient>;
  let userIds: Record<UserKey, string>;
  let shop: string;
  let godown: string;
  let product: string;
  let product2: string;
  let inactiveProduct: string;

  const onHand = async (branch: string, productId: string) => {
    const { data, error } = await admin
      .from("stock_movements")
      .select("quantity")
      .eq("branch_id", branch)
      .eq("product_id", productId);
    expect(error).toBeNull();
    return (data ?? []).reduce((sum, r) => sum + Number(r.quantity), 0);
  };

  const purchase = (
    actor: Actor,
    branch: string,
    lines: unknown,
    reference: string | null = null,
  ) =>
    clients[actor].rpc("record_purchase", {
      p_branch_id: branch,
      p_lines: lines,
      p_reference: reference,
    });

  const adjust = (
    actor: Actor,
    branch: string,
    productId: string,
    quantity: number | string,
    reason: string | null,
  ) =>
    clients[actor].rpc("record_adjustment", {
      p_branch_id: branch,
      p_product_id: productId,
      p_quantity: quantity,
      p_reason: reason,
    });

  beforeAll(async () => {
    clients = await signedInClients(ALL_ACTORS);
    userIds = await seedUserIds();
    ({ shop, godown } = await seedBranchIds());
    product = await createTestProduct(tmp, "a");
    product2 = await createTestProduct(tmp, "b");
    inactiveProduct = await createTestProduct(tmp, "off", false);
  });

  afterAll(async () => {
    await cleanupTestProducts(tmp);
  });

  describe("record_purchase roles", () => {
    it("owner can receive at any branch", async () => {
      expect((await purchase("owner", shop, [{ product_id: product, quantity: "10" }], "bill-1")).error).toBeNull();
      expect((await purchase("owner", godown, [{ product_id: product, quantity: "4" }])).error).toBeNull();
      expect(await onHand(shop, product)).toBe(10);
      expect(await onHand(godown, product)).toBe(4);
    });

    it("manager can receive at their own branch, with fractions", async () => {
      const { error } = await purchase("manager", shop, [{ product_id: product, quantity: "2.5" }]);
      expect(error).toBeNull();
      expect(await onHand(shop, product)).toBe(12.5);
    });

    it("stores the reference and the caller as created_by", async () => {
      const { data } = await admin
        .from("stock_movements")
        .select("reference, created_by, type")
        .eq("product_id", product)
        .eq("branch_id", shop)
        .eq("reference", "bill-1")
        .single();
      expect(data).toMatchObject({ reference: "bill-1", created_by: userIds.owner, type: "purchase" });
    });

    it("manager cannot receive at a branch they are not linked to", async () => {
      const { error } = await purchase("manager", godown, [{ product_id: product, quantity: "1" }]);
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(await onHand(godown, product)).toBe(4);
    });

    it.each(["cashier", "online", "inactive", "anon"] as const)("%s cannot receive", async (actor) => {
      const { error } = await purchase(actor, shop, [{ product_id: product, quantity: "1" }]);
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(await onHand(shop, product)).toBe(12.5);
    });
  });

  describe("record_purchase validation", () => {
    it.each([
      ["zero quantity", [{ product_id: "P", quantity: "0" }]],
      ["negative quantity", [{ product_id: "P", quantity: "-3" }]],
      ["four decimals", [{ product_id: "P", quantity: "1.2345" }]],
      ["no lines", []],
    ])("rejects %s", async (_label, lines) => {
      const fixed = JSON.parse(JSON.stringify(lines).replace(/"P"/g, `"${product}"`));
      const { error } = await purchase("owner", shop, fixed);
      expect(error?.code).toBe(CHECK_VIOLATION);
    });

    it("rejects the same product twice", async () => {
      const { error } = await purchase("owner", shop, [
        { product_id: product, quantity: "1" },
        { product_id: product, quantity: "2" },
      ]);
      expect(error?.code).toBe(CHECK_VIOLATION);
    });

    it("rejects an inactive product", async () => {
      const { error } = await purchase("owner", shop, [{ product_id: inactiveProduct, quantity: "1" }]);
      expect(error?.code).toBe(CHECK_VIOLATION);
    });

    it("rolls back every line when one line is bad", async () => {
      const { error } = await purchase("owner", shop, [
        { product_id: product2, quantity: "5" },
        { product_id: inactiveProduct, quantity: "1" },
      ]);
      expect(error?.code).toBe(CHECK_VIOLATION);
      expect(await onHand(shop, product2)).toBe(0);
    });

    it("writes all lines of a good receipt", async () => {
      const { error } = await purchase("manager", shop, [
        { product_id: product2, quantity: "7" },
        { product_id: product, quantity: "0.5" },
      ]);
      expect(error).toBeNull();
      expect(await onHand(shop, product2)).toBe(7);
      expect(await onHand(shop, product)).toBe(13);
    });
  });

  describe("record_adjustment", () => {
    it("owner can adjust down and the audit log records it", async () => {
      const { error } = await adjust("owner", shop, product, -3, "damaged in transit");
      expect(error).toBeNull();
      expect(await onHand(shop, product)).toBe(10);

      const { data } = await admin
        .from("audit_log")
        .select("actor_id, action, new_values")
        .eq("entity", "stock_movements")
        .eq("entity_id", product)
        .eq("action", "stock_adjustment");
      expect(data).toHaveLength(1);
      expect(data?.[0].actor_id).toBe(userIds.owner);
      expect(data?.[0].new_values).toMatchObject({
        branch_id: shop,
        quantity: -3,
        reason: "damaged in transit",
      });
    });

    it("manager can adjust up at their branch", async () => {
      const { error } = await adjust("manager", shop, product, "1.25", "count correction");
      expect(error).toBeNull();
      expect(await onHand(shop, product)).toBe(11.25);
    });

    it("blocks an adjustment that would go below zero, and writes nothing", async () => {
      const { error } = await adjust("owner", shop, product, -100, "typo");
      expect(error?.code).toBe(CHECK_VIOLATION);
      expect(await onHand(shop, product)).toBe(11.25);
    });

    it("allows taking stock exactly to zero", async () => {
      const { error } = await adjust("owner", godown, product, -4, "write-off");
      expect(error).toBeNull();
      expect(await onHand(godown, product)).toBe(0);
    });

    it.each([
      ["no reason", 1, null],
      ["blank reason", 1, "   "],
      ["zero quantity", 0, "why"],
      ["four decimals", "1.2345", "why"],
    ])("rejects %s", async (_label, quantity, reason) => {
      const { error } = await adjust("owner", shop, product, quantity, reason);
      expect(error?.code).toBe(CHECK_VIOLATION);
    });

    it("rejects an inactive product", async () => {
      const { error } = await adjust("owner", shop, inactiveProduct, 1, "why");
      expect(error?.code).toBe(CHECK_VIOLATION);
    });

    it("manager cannot adjust another branch", async () => {
      const { error } = await adjust("manager", godown, product, 1, "why");
      expect(error?.code).toBe(PERMISSION_DENIED);
    });

    it.each(["cashier", "online", "inactive", "anon"] as const)("%s cannot adjust", async (actor) => {
      const { error } = await adjust(actor, shop, product, 1, "why");
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(await onHand(shop, product)).toBe(11.25);
    });

    it("left exactly the two successful adjustments in the audit log", async () => {
      const { data } = await admin
        .from("audit_log")
        .select("id")
        .eq("entity", "stock_movements")
        .eq("entity_id", product)
        .eq("action", "stock_adjustment");
      // owner -3, manager +1.25, owner -4 (godown)
      expect(data).toHaveLength(3);
    });
  });
});
