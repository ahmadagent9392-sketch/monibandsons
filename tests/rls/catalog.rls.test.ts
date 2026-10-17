import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adminClient,
  ALL_ACTORS,
  NON_OWNER_USERS,
  PERMISSION_DENIED,
  signedInClients,
  type Actor,
} from "./helpers";

const ACTIVE_STAFF = ["owner", "manager", "cashier", "online"] as const;

describe("categories and products RLS", () => {
  const admin = adminClient();
  const tmp = "rls-tmp-catalog-";
  let clients: Record<Actor, SupabaseClient>;
  let categoryId: string;
  let productId: string;

  beforeAll(async () => {
    clients = await signedInClients(ALL_ACTORS);

    const { data: category, error: categoryError } = await admin
      .from("categories")
      .insert({ name: `${tmp}cat-${Date.now()}` })
      .select("id")
      .single();
    if (categoryError) throw new Error(categoryError.message);
    categoryId = category.id;

    const { data: product, error: productError } = await admin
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
    // Products first: category_id is ON DELETE RESTRICT.
    const { data: products } = await admin
      .from("products")
      .select("id")
      .like("name", `${tmp}%`);
    const ids = (products ?? []).map((p) => p.id);
    if (ids.length > 0) {
      await admin.from("audit_log").delete().eq("entity", "products").in("entity_id", ids);
    }
    await admin.from("products").delete().like("name", `${tmp}%`);
    await admin.from("categories").delete().like("name", `${tmp}%`);
  });

  describe.each([
    {
      table: "categories",
      id: () => categoryId,
      newRow: (label: string) => ({ name: `${tmp}${label}-${Date.now()}` }),
      patch: { is_active: false },
      column: "is_active",
      original: true,
    },
    {
      table: "products",
      id: () => productId,
      newRow: (label: string) => ({
        name: `${tmp}${label}-${Date.now()}`,
        category_id: categoryId,
        unit: "pcs",
        retail_price_paisa: 500,
      }),
      patch: { description: "hacked" },
      column: "description",
      original: null,
    },
  ])("$table", ({ table, id, newRow, patch, column, original }) => {
    describe("select", () => {
      it.each(ACTIVE_STAFF)("%s can read", async (actor) => {
        const { data, error } = await clients[actor].from(table).select("id").eq("id", id());
        expect(error).toBeNull();
        expect(data).toHaveLength(1);
      });

      it("a deactivated user sees nothing", async () => {
        const { data, error } = await clients.inactive.from(table).select("id");
        expect(error).toBeNull();
        expect(data).toEqual([]);
      });

      it("anonymous is denied", async () => {
        const { data, error } = await clients.anon.from(table).select("id");
        expect(error?.code).toBe(PERMISSION_DENIED);
        expect(data).toBeNull();
      });
    });

    describe("insert", () => {
      it("owner can insert", async () => {
        const { data, error } = await clients.owner
          .from(table)
          .insert(newRow("owner"))
          .select("id");
        expect(error).toBeNull();
        expect(data).toHaveLength(1);
      });

      it.each(NON_OWNER_USERS)("%s cannot insert", async (actor) => {
        const { error } = await clients[actor].from(table).insert(newRow(actor));
        expect(error?.code).toBe(PERMISSION_DENIED);
      });

      it("anonymous cannot insert", async () => {
        const { error } = await clients.anon.from(table).insert(newRow("anon"));
        expect(error?.code).toBe(PERMISSION_DENIED);
      });
    });

    describe("update", () => {
      it.each(NON_OWNER_USERS)("%s cannot update (0 rows affected)", async (actor) => {
        const { data, error } = await clients[actor]
          .from(table)
          .update(patch)
          .eq("id", id())
          .select("id");
        expect(error).toBeNull();
        expect(data).toEqual([]);

        const { data: row } = await admin.from(table).select(column).eq("id", id()).single();
        expect((row as Record<string, unknown> | null)?.[column]).toBe(original);
      });

      it("anonymous cannot update", async () => {
        const { error } = await clients.anon.from(table).update(patch).eq("id", id());
        expect(error?.code).toBe(PERMISSION_DENIED);
      });

      it("owner can update, and updated_at moves forward", async () => {
        const { data, error } = await clients.owner
          .from(table)
          .update(patch)
          .eq("id", id())
          .select("created_at, updated_at");
        expect(error).toBeNull();
        expect(data).toHaveLength(1);
        expect(new Date(data?.[0].updated_at).getTime()).toBeGreaterThan(
          new Date(data?.[0].created_at).getTime(),
        );
      });
    });

    describe("delete", () => {
      it.each(ALL_ACTORS)("%s cannot delete", async (actor) => {
        const { error } = await clients[actor].from(table).delete().eq("id", id());
        expect(error?.code).toBe(PERMISSION_DENIED);

        const { data } = await admin.from(table).select("id").eq("id", id());
        expect(data).toHaveLength(1);
      });
    });
  });

  describe("products constraints", () => {
    it("rejects a negative price", async () => {
      const { error } = await clients.owner.from("products").insert({
        name: `${tmp}neg-${Date.now()}`,
        category_id: categoryId,
        unit: "pcs",
        retail_price_paisa: -1,
      });
      expect(error?.code).toBe("23514");
    });

    it("rejects a duplicate product name", async () => {
      const { data: existing } = await admin
        .from("products")
        .select("name")
        .eq("id", productId)
        .single();
      const { error } = await clients.owner.from("products").insert({
        name: existing?.name,
        category_id: categoryId,
        unit: "pcs",
        retail_price_paisa: 1,
      });
      expect(error?.code).toBe("23505");
    });

    it("cannot delete a category that still has products", async () => {
      const { error } = await admin.from("categories").delete().eq("id", categoryId);
      expect(error?.code).toBe("23503");
    });
  });
});
