import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adminClient,
  ALL_ACTORS,
  GODOWN_NAME,
  NON_OWNER_USERS,
  PERMISSION_DENIED,
  SHOP_NAME,
  signedInClients,
  type Actor,
} from "./helpers";

describe("branches RLS", () => {
  const admin = adminClient();
  const tmpPrefix = "rls-tmp-";
  // Unique valid branch code (2-8 chars of A-Z0-9), required since 004.
  const tmpCode = () => `T${Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, "0")}`;
  let clients: Record<Actor, SupabaseClient>;
  let tmpId: string;

  beforeAll(async () => {
    clients = await signedInClients(ALL_ACTORS);
    const { data, error } = await admin
      .from("branches")
      .insert({ name: `${tmpPrefix}${Date.now()}`, code: tmpCode(), kind: "shop" })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    tmpId = data.id;
  });

  afterAll(async () => {
    await admin.from("branches").delete().like("name", `${tmpPrefix}%`);
  });

  describe("select", () => {
    it.each(["owner", "manager", "cashier", "online"] as const)(
      "%s can read branches",
      async (actor) => {
        const { data, error } = await clients[actor]
          .from("branches")
          .select("name");
        expect(error).toBeNull();
        const names = (data ?? []).map((b) => b.name);
        expect(names).toContain(SHOP_NAME);
        expect(names).toContain(GODOWN_NAME);
      },
    );

    it("a deactivated user sees nothing", async () => {
      const { data, error } = await clients.inactive.from("branches").select("name");
      expect(error).toBeNull();
      expect(data).toEqual([]);
    });

    it("anonymous is denied", async () => {
      const { data, error } = await clients.anon.from("branches").select("name");
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(data).toBeNull();
    });
  });

  describe("insert", () => {
    it("owner can insert", async () => {
      const { data, error } = await clients.owner
        .from("branches")
        .insert({ name: `${tmpPrefix}owner-${Date.now()}`, code: tmpCode(), kind: "godown" })
        .select("id");
      expect(error).toBeNull();
      expect(data).toHaveLength(1);
    });

    it.each(NON_OWNER_USERS)("%s cannot insert", async (actor) => {
      const { error } = await clients[actor]
        .from("branches")
        .insert({ name: `${tmpPrefix}${actor}-${Date.now()}`, code: tmpCode(), kind: "shop" });
      expect(error?.code).toBe(PERMISSION_DENIED);
    });

    it("anonymous cannot insert", async () => {
      const { error } = await clients.anon
        .from("branches")
        .insert({ name: `${tmpPrefix}anon-${Date.now()}`, code: tmpCode(), kind: "shop" });
      expect(error?.code).toBe(PERMISSION_DENIED);
    });
  });

  describe("update", () => {
    it.each(NON_OWNER_USERS)("%s cannot update (0 rows affected)", async (actor) => {
      const { data, error } = await clients[actor]
        .from("branches")
        .update({ address: "hacked" })
        .eq("id", tmpId)
        .select("id");
      expect(error).toBeNull();
      expect(data).toEqual([]);

      const { data: row } = await admin
        .from("branches")
        .select("address")
        .eq("id", tmpId)
        .single();
      expect(row?.address).toBeNull();
    });

    it("anonymous cannot update", async () => {
      const { error } = await clients.anon
        .from("branches")
        .update({ address: "hacked" })
        .eq("id", tmpId);
      expect(error?.code).toBe(PERMISSION_DENIED);
    });

    it("owner can update, and updated_at moves forward", async () => {
      const { data, error } = await clients.owner
        .from("branches")
        .update({ address: "owner-set" })
        .eq("id", tmpId)
        .select("address, created_at, updated_at");
      expect(error).toBeNull();
      expect(data).toHaveLength(1);
      expect(data?.[0].address).toBe("owner-set");
      expect(new Date(data?.[0].updated_at).getTime()).toBeGreaterThan(
        new Date(data?.[0].created_at).getTime(),
      );
    });
  });

  describe("delete", () => {
    it.each(ALL_ACTORS)("%s cannot delete", async (actor) => {
      const { error } = await clients[actor].from("branches").delete().eq("id", tmpId);
      expect(error?.code).toBe(PERMISSION_DENIED);

      const { data } = await admin.from("branches").select("id").eq("id", tmpId);
      expect(data).toHaveLength(1);
    });
  });
});
