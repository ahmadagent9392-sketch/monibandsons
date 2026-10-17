import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import {
  adminClient,
  ALL_ACTORS,
  NON_OWNER_USERS,
  PERMISSION_DENIED,
  seedBranchIds,
  seedUserIds,
  signedInClients,
  type Actor,
  type UserKey,
} from "./helpers";

describe("staff_profiles RLS", () => {
  const admin = adminClient();
  let clients: Record<Actor, SupabaseClient>;
  let ids: Record<UserKey, string>;

  beforeAll(async () => {
    clients = await signedInClients(ALL_ACTORS);
    ids = await seedUserIds();
  });

  describe("select", () => {
    it("owner reads every seeded profile", async () => {
      const { data, error } = await clients.owner
        .from("staff_profiles")
        .select("user_id");
      expect(error).toBeNull();
      const got = (data ?? []).map((r) => r.user_id);
      for (const id of Object.values(ids)) expect(got).toContain(id);
    });

    it.each(["manager", "cashier", "online"] as const)(
      "%s reads only their own profile",
      async (actor) => {
        const { data, error } = await clients[actor]
          .from("staff_profiles")
          .select("user_id, role");
        expect(error).toBeNull();
        expect(data).toHaveLength(1);
        expect(data?.[0].user_id).toBe(ids[actor]);
      },
    );

    it("a deactivated user sees nothing", async () => {
      const { data, error } = await clients.inactive
        .from("staff_profiles")
        .select("user_id");
      expect(error).toBeNull();
      expect(data).toEqual([]);
    });

    it("anonymous is denied", async () => {
      const { data, error } = await clients.anon.from("staff_profiles").select("user_id");
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(data).toBeNull();
    });
  });

  describe("insert", () => {
    it.each(NON_OWNER_USERS)("%s cannot insert a profile", async (actor) => {
      const { error } = await clients[actor].from("staff_profiles").insert({
        user_id: randomUUID(),
        full_name: "Intruder",
        role: "owner",
      });
      expect(error?.code).toBe(PERMISSION_DENIED);
    });

    it("anonymous cannot insert a profile", async () => {
      const { error } = await clients.anon.from("staff_profiles").insert({
        user_id: randomUUID(),
        full_name: "Intruder",
        role: "owner",
      });
      expect(error?.code).toBe(PERMISSION_DENIED);
    });
  });

  describe("update", () => {
    it.each(NON_OWNER_USERS)(
      "%s cannot promote themselves (0 rows affected)",
      async (actor) => {
        const { data, error } = await clients[actor]
          .from("staff_profiles")
          .update({ role: "owner" })
          .eq("user_id", ids[actor])
          .select("user_id");
        expect(error).toBeNull();
        expect(data).toEqual([]);

        const { data: row } = await admin
          .from("staff_profiles")
          .select("role")
          .eq("user_id", ids[actor])
          .single();
        expect(row?.role).not.toBe("owner");
      },
    );

    it("a cashier cannot edit someone else's profile", async () => {
      const { data, error } = await clients.cashier
        .from("staff_profiles")
        .update({ full_name: "hacked" })
        .eq("user_id", ids.owner)
        .select("user_id");
      expect(error).toBeNull();
      expect(data).toEqual([]);
    });

    it("anonymous cannot update", async () => {
      const { error } = await clients.anon
        .from("staff_profiles")
        .update({ full_name: "hacked" })
        .eq("user_id", ids.cashier);
      expect(error?.code).toBe(PERMISSION_DENIED);
    });

    it("owner can update a profile, and updated_at moves forward", async () => {
      const { data: before } = await admin
        .from("staff_profiles")
        .select("full_name, updated_at")
        .eq("user_id", ids.cashier)
        .single();
      try {
        const { data, error } = await clients.owner
          .from("staff_profiles")
          .update({ full_name: "Test Cashier (edited)" })
          .eq("user_id", ids.cashier)
          .select("full_name, updated_at");
        expect(error).toBeNull();
        expect(data).toHaveLength(1);
        expect(new Date(data?.[0].updated_at).getTime()).toBeGreaterThan(
          new Date(before?.updated_at).getTime(),
        );
      } finally {
        await admin
          .from("staff_profiles")
          .update({ full_name: before?.full_name })
          .eq("user_id", ids.cashier);
      }
    });
  });

  describe("delete", () => {
    it.each(ALL_ACTORS)("%s cannot delete a profile", async (actor) => {
      const { error } = await clients[actor]
        .from("staff_profiles")
        .delete()
        .eq("user_id", ids.cashier);
      expect(error?.code).toBe(PERMISSION_DENIED);

      const { data } = await admin
        .from("staff_profiles")
        .select("user_id")
        .eq("user_id", ids.cashier);
      expect(data).toHaveLength(1);
    });
  });
});

describe("staff_branches RLS", () => {
  const admin = adminClient();
  let clients: Record<Actor, SupabaseClient>;
  let ids: Record<UserKey, string>;
  let branchIds: { shop: string; godown: string };

  beforeAll(async () => {
    clients = await signedInClients(ALL_ACTORS);
    ids = await seedUserIds();
    branchIds = await seedBranchIds();
  });

  describe("select", () => {
    it("owner reads all seeded links", async () => {
      const { data, error } = await clients.owner
        .from("staff_branches")
        .select("user_id")
        .in("user_id", Object.values(ids));
      expect(error).toBeNull();
      expect(data).toHaveLength(4);
    });

    it.each(["manager", "cashier", "online"] as const)(
      "%s reads only their own links",
      async (actor) => {
        const { data, error } = await clients[actor]
          .from("staff_branches")
          .select("user_id, branch_id");
        expect(error).toBeNull();
        expect(data).toEqual([
          { user_id: ids[actor], branch_id: branchIds.shop },
        ]);
      },
    );

    it("a deactivated user sees nothing", async () => {
      const { data, error } = await clients.inactive
        .from("staff_branches")
        .select("user_id");
      expect(error).toBeNull();
      expect(data).toEqual([]);
    });

    it("anonymous is denied", async () => {
      const { data, error } = await clients.anon.from("staff_branches").select("user_id");
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(data).toBeNull();
    });
  });

  describe("insert and delete", () => {
    it.each(NON_OWNER_USERS)("%s cannot add a branch link", async (actor) => {
      const { error } = await clients[actor].from("staff_branches").insert({
        user_id: ids[actor],
        branch_id: branchIds.godown,
      });
      expect(error?.code).toBe(PERMISSION_DENIED);
    });

    it("anonymous cannot add a branch link", async () => {
      const { error } = await clients.anon.from("staff_branches").insert({
        user_id: ids.cashier,
        branch_id: branchIds.godown,
      });
      expect(error?.code).toBe(PERMISSION_DENIED);
    });

    it.each(NON_OWNER_USERS)(
      "%s cannot remove a branch link (0 rows affected)",
      async (actor) => {
        const { data, error } = await clients[actor]
          .from("staff_branches")
          .delete()
          .eq("user_id", ids[actor])
          .select("user_id");
        expect(error).toBeNull();
        expect(data).toEqual([]);

        const { data: still } = await admin
          .from("staff_branches")
          .select("user_id")
          .eq("user_id", ids[actor]);
        expect(still).toHaveLength(1);
      },
    );

    it("owner can add and remove a branch link", async () => {
      try {
        const { error } = await clients.owner.from("staff_branches").insert({
          user_id: ids.cashier,
          branch_id: branchIds.godown,
        });
        expect(error).toBeNull();
      } finally {
        const { data, error } = await clients.owner
          .from("staff_branches")
          .delete()
          .eq("user_id", ids.cashier)
          .eq("branch_id", branchIds.godown)
          .select("user_id");
        expect(error).toBeNull();
        expect(data).toHaveLength(1);
      }
    });
  });
});
