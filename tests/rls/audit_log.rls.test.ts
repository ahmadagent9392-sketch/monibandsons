import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adminClient,
  ALL_ACTORS,
  NON_OWNER_USERS,
  PERMISSION_DENIED,
  seedUserIds,
  signedInClients,
  type Actor,
  type UserKey,
} from "./helpers";

describe("audit_log RLS and product price trigger", () => {
  const admin = adminClient();
  const tmp = "rls-tmp-audit-";
  let clients: Record<Actor, SupabaseClient>;
  let userIds: Record<UserKey, string>;
  let categoryId: string;
  let productId: string;

  const productAudit = () =>
    admin
      .from("audit_log")
      .select("action, actor_id, old_values, new_values")
      .eq("entity", "products")
      .eq("entity_id", productId)
      .order("id");

  beforeAll(async () => {
    clients = await signedInClients(ALL_ACTORS);
    userIds = await seedUserIds();

    const { data: category, error: categoryError } = await admin
      .from("categories")
      .insert({ name: `${tmp}cat-${Date.now()}` })
      .select("id")
      .single();
    if (categoryError) throw new Error(categoryError.message);
    categoryId = category.id;

    // Created as the owner so the trigger records a real actor.
    const { data: product, error: productError } = await clients.owner
      .from("products")
      .insert({
        name: `${tmp}prod-${Date.now()}`,
        category_id: categoryId,
        unit: "pcs",
        retail_price_paisa: 10000,
      })
      .select("id")
      .single();
    if (productError) throw new Error(productError.message);
    productId = product.id;
  });

  afterAll(async () => {
    if (productId) {
      await admin.from("audit_log").delete().eq("entity", "products").eq("entity_id", productId);
    }
    await admin.from("products").delete().like("name", `${tmp}%`);
    await admin.from("categories").delete().like("name", `${tmp}%`);
  });

  describe("price trigger", () => {
    it("records the initial price with the owner as actor", async () => {
      const { data, error } = await productAudit();
      expect(error).toBeNull();
      expect(data).toHaveLength(1);
      expect(data?.[0]).toMatchObject({
        action: "price_set",
        actor_id: userIds.owner,
        old_values: null,
        new_values: { retail_price_paisa: 10000 },
      });
    });

    it("records a price change with old and new values", async () => {
      const { error } = await clients.owner
        .from("products")
        .update({ retail_price_paisa: 12550 })
        .eq("id", productId);
      expect(error).toBeNull();

      const { data } = await productAudit();
      expect(data).toHaveLength(2);
      expect(data?.[1]).toMatchObject({
        action: "price_change",
        actor_id: userIds.owner,
        old_values: { retail_price_paisa: 10000 },
        new_values: { retail_price_paisa: 12550 },
      });
    });

    it("does not record an update that leaves the price unchanged", async () => {
      const { error } = await clients.owner
        .from("products")
        .update({ retail_price_paisa: 12550, description: "same price" })
        .eq("id", productId);
      expect(error).toBeNull();

      const { data } = await productAudit();
      expect(data).toHaveLength(2);
    });

    it("does not record a change that is not the price", async () => {
      await clients.owner.from("products").update({ unit: "box" }).eq("id", productId);
      const { data } = await productAudit();
      expect(data).toHaveLength(2);
    });
  });

  describe("select", () => {
    it("owner can read the audit log", async () => {
      const { data, error } = await clients.owner
        .from("audit_log")
        .select("id")
        .eq("entity_id", productId);
      expect(error).toBeNull();
      expect(data?.length).toBeGreaterThanOrEqual(2);
    });

    it.each(NON_OWNER_USERS)("%s sees no rows", async (actor) => {
      const { data, error } = await clients[actor]
        .from("audit_log")
        .select("id")
        .eq("entity_id", productId);
      expect(error).toBeNull();
      expect(data).toEqual([]);
    });

    it("anonymous is denied", async () => {
      const { data, error } = await clients.anon.from("audit_log").select("id");
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(data).toBeNull();
    });
  });

  describe("direct writes are denied to everyone", () => {
    it.each(ALL_ACTORS)("%s cannot insert", async (actor) => {
      const { error } = await clients[actor]
        .from("audit_log")
        .insert({ entity: "products", entity_id: productId, action: "forged" });
      expect(error?.code).toBe(PERMISSION_DENIED);
    });

    it.each(ALL_ACTORS)("%s cannot update", async (actor) => {
      const { error } = await clients[actor]
        .from("audit_log")
        .update({ action: "tampered" })
        .eq("entity_id", productId);
      expect(error?.code).toBe(PERMISSION_DENIED);
    });

    it.each(ALL_ACTORS)("%s cannot delete", async (actor) => {
      const { error } = await clients[actor]
        .from("audit_log")
        .delete()
        .eq("entity_id", productId);
      expect(error?.code).toBe(PERMISSION_DENIED);

      const { data } = await productAudit();
      expect(data).toHaveLength(2);
    });
  });
});
