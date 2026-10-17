import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

const CHECK_VIOLATION = "23514";
const FOREIGN_KEY_VIOLATION = "23503";

describe("save_staff RPC", () => {
  const admin = adminClient();
  let clients: Record<Actor, SupabaseClient>;
  let ids: Record<UserKey, string>;
  let branchIds: { shop: string; godown: string };

  const call = (client: SupabaseClient, args: {
    userId: string;
    fullName: string;
    role: string;
    branches: string[];
  }) =>
    client.rpc("save_staff", {
      p_user_id: args.userId,
      p_full_name: args.fullName,
      p_role: args.role,
      p_branch_ids: args.branches,
    });

  const profileOf = async (userId: string) =>
    (await admin.from("staff_profiles").select("full_name, role, is_active").eq("user_id", userId).single()).data;

  const linksOf = async (userId: string) =>
    ((await admin.from("staff_branches").select("branch_id").eq("user_id", userId)).data ?? [])
      .map((l) => l.branch_id)
      .sort();

  beforeAll(async () => {
    clients = await signedInClients(ALL_ACTORS);
    ids = await seedUserIds();
    branchIds = await seedBranchIds();
  });

  // Put the seeded cashier back exactly as the seed script made it.
  afterAll(async () => {
    await call(clients.owner, {
      userId: ids.cashier,
      fullName: "Test Cashier",
      role: "cashier",
      branches: [branchIds.shop],
    });
  });

  describe("who may call it", () => {
    it("anonymous is denied", async () => {
      const { error } = await call(clients.anon, {
        userId: ids.cashier,
        fullName: "hacked",
        role: "owner",
        branches: [],
      });
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect((await profileOf(ids.cashier))?.full_name).toBe("Test Cashier");
    });

    it.each(NON_OWNER_USERS)("%s cannot promote themselves", async (actor) => {
      const before = await profileOf(ids[actor]);
      const { error } = await call(clients[actor], {
        userId: ids[actor],
        fullName: "hacked",
        role: "owner",
        branches: [],
      });
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(await profileOf(ids[actor])).toEqual(before);
    });

    it.each(NON_OWNER_USERS)("%s cannot edit someone else", async (actor) => {
      const before = await profileOf(ids.owner);
      const { error } = await call(clients[actor], {
        userId: ids.owner,
        fullName: "hacked",
        role: "owner",
        branches: [],
      });
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(await profileOf(ids.owner)).toEqual(before);
    });
  });

  describe("as owner", () => {
    it("updates name and replaces branch links", async () => {
      const { error } = await call(clients.owner, {
        userId: ids.cashier,
        fullName: "Test Cashier (rpc)",
        role: "cashier",
        branches: [branchIds.godown],
      });
      expect(error).toBeNull();
      expect((await profileOf(ids.cashier))?.full_name).toBe("Test Cashier (rpc)");
      expect(await linksOf(ids.cashier)).toEqual([branchIds.godown]);
    });

    it("de-duplicates repeated branch ids", async () => {
      const { error } = await call(clients.owner, {
        userId: ids.cashier,
        fullName: "Test Cashier",
        role: "cashier",
        branches: [branchIds.shop, branchIds.shop],
      });
      expect(error).toBeNull();
      expect(await linksOf(ids.cashier)).toEqual([branchIds.shop]);
    });

    it("never changes is_active", async () => {
      const { error } = await call(clients.owner, {
        userId: ids.inactive,
        fullName: "Test Inactive Staff",
        role: "cashier",
        branches: [branchIds.shop],
      });
      expect(error).toBeNull();
      expect((await profileOf(ids.inactive))?.is_active).toBe(false);
    });
  });

  describe("branch-count rules (D2) are enforced in the database", () => {
    it.each([
      ["cashier with two branches", "cashier", () => [branchIds.shop, branchIds.godown]],
      ["cashier with no branch", "cashier", () => []],
      ["branch_manager with no branch", "branch_manager", () => []],
      ["owner with a branch", "owner", () => [branchIds.shop]],
    ])("rejects %s and changes nothing", async (_label, role, branches) => {
      const before = await profileOf(ids.cashier);
      const linksBefore = await linksOf(ids.cashier);
      const { error } = await call(clients.owner, {
        userId: ids.cashier,
        fullName: "should not stick",
        role,
        branches: branches(),
      });
      expect(error?.code).toBe(CHECK_VIOLATION);
      expect(await profileOf(ids.cashier)).toEqual(before);
      expect(await linksOf(ids.cashier)).toEqual(linksBefore);
    });
  });

  describe("atomicity", () => {
    it("an unknown branch id rolls back the profile change too", async () => {
      const before = await profileOf(ids.cashier);
      const linksBefore = await linksOf(ids.cashier);
      const { error } = await call(clients.owner, {
        userId: ids.cashier,
        fullName: "half-saved?",
        role: "online_staff",
        branches: [branchIds.godown, randomUUID()],
      });
      expect(error?.code).toBe(FOREIGN_KEY_VIOLATION);
      // Both the profile upsert and the link replacement must be undone.
      expect(await profileOf(ids.cashier)).toEqual(before);
      expect(await linksOf(ids.cashier)).toEqual(linksBefore);
    });
  });
});
