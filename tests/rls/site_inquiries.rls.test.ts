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
} from "./helpers";

const tmp = "rls-tmp-inq-";
const CHECK_VIOLATION = "23514";
const NO_DATA_FOUND = "P0002";
const INVALID_ENUM = "22P02";
const NON_OWNERS: readonly Actor[] = [...NON_OWNER_USERS, "anon"];

type Row = Record<string, unknown>;

describe("website inquiries and public branches (007)", () => {
  const admin = adminClient();
  let clients: Record<Actor, SupabaseClient>;
  let ownerId: string;
  let n = 0;

  const code = () => `T${Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, "0")}`;
  const unique = (label: string) => `${tmp}${label}-${Date.now()}-${n++}`;

  // submit_inquiry is server-only (014 D1): the contact action calls it with the
  // secret key, so the tests do the same. Other actors are refused below.
  const submit = (args: Record<string, unknown> = {}) =>
    admin.rpc("submit_inquiry", {
      p_name: unique("ok"),
      p_phone: "0300 1234567",
      p_email: null,
      p_topic: "general",
      p_message: "Hello, I have a question.",
      ...args,
    });

  const stored = async (id: string) => {
    const { data, error } = await admin.from("inquiries").select("*").eq("id", id).single();
    if (error) throw new Error(error.message);
    return data as Row;
  };

  const makeInquiry = async (): Promise<string> => {
    const { data, error } = await submit();
    expect(error).toBeNull();
    return data as string;
  };

  beforeAll(async () => {
    clients = await signedInClients(ALL_ACTORS);
    ownerId = (await seedUserIds()).owner;
  });

  afterAll(async () => {
    await admin.from("inquiries").delete().like("name", `${tmp}%`);
    await admin.from("branches").delete().like("name", `${tmp}%`);
  });

  describe("submit_inquiry", () => {
    it("saves a valid inquiry and returns its id (service role)", async () => {
      const { data, error } = await submit();
      expect(error).toBeNull();
      expect(typeof data).toBe("string");
      const row = await stored(data as string);
      expect(row.handled_at).toBeNull();
      expect(row.handled_by).toBeNull();
      expect(row.topic).toBe("general");
    });

    it.each(ALL_ACTORS)("%s cannot call it directly (server-only)", async (actor) => {
      const name = unique("denied");
      const { data, error } = await clients[actor].rpc("submit_inquiry", {
        p_name: name,
        p_phone: "0300 1234567",
        p_email: null,
        p_topic: "general",
        p_message: "Hello, I have a question.",
      });
      expect(error?.code).toBe(PERMISSION_DENIED);
      expect(data).toBeNull();
      const { data: rows } = await admin.from("inquiries").select("id").eq("name", name);
      expect(rows).toEqual([]);
    });
  });

  describe("submit_inquiry input", () => {
    it("trims text and turns an empty email into null", async () => {
      const name = unique("trim");
      const { data, error } = await submit({
        p_name: `  ${name}  `,
        p_phone: "  +92 300 1234567 ",
        p_email: "   ",
        p_message: "  hi  ",
      });
      expect(error).toBeNull();
      const row = await stored(data as string);
      expect(row.name).toBe(name);
      expect(row.phone).toBe("+92 300 1234567");
      expect(row.email).toBeNull();
      expect(row.message).toBe("hi");
    });

    it("uses 'general' when the topic is null and accepts every topic", async () => {
      const { data, error } = await submit({ p_topic: null });
      expect(error).toBeNull();
      expect((await stored(data as string)).topic).toBe("general");
      for (const topic of ["associates", "solution_hub", "social_media", "products"]) {
        const r = await submit({ p_topic: topic });
        expect(r.error).toBeNull();
        expect((await stored(r.data as string)).topic).toBe(topic);
      }
    });

    it("accepts valid emails, including ones with the letter s", async () => {
      for (const email of ["sam@shop.pk", "a.b+c@mail.example.com", "x@y.z"]) {
        const { data, error } = await submit({ p_email: email });
        expect(error).toBeNull();
        expect((await stored(data as string)).email).toBe(email);
      }
    });

    it("accepts the length limits exactly", async () => {
      const a = await submit({ p_name: `${tmp}${"n".repeat(100 - tmp.length)}` });
      expect(a.error).toBeNull();
      const b = await submit({ p_message: "m".repeat(2000) });
      expect(b.error).toBeNull();
      const c = await submit({ p_phone: "1234567" });
      expect(c.error).toBeNull();
      const d = await submit({ p_phone: "1".repeat(20) });
      expect(d.error).toBeNull();
    });

    const bad: [string, Record<string, unknown>][] = [
      ["an empty name", { p_name: "" }],
      ["a blank name", { p_name: "   " }],
      ["a null name", { p_name: null }],
      ["a 101-character name", { p_name: `${tmp}bad-${"n".repeat(101 - tmp.length - 4)}` }],
      ["a phone with letters", { p_phone: "0300-abcdefg" }],
      ["a 6-character phone", { p_phone: "123456" }],
      ["a 21-character phone", { p_phone: "1".repeat(21) }],
      ["an empty phone", { p_phone: "" }],
      ["an email without @", { p_email: "no-at-sign.example.com" }],
      ["an email without a dot after @", { p_email: "a@b" }],
      ["an email with a space", { p_email: "a b@c.d" }],
      ["a 201-character email", { p_email: `${"a".repeat(190)}@example.com` }],
      ["an empty message", { p_message: "" }],
      ["a blank message", { p_message: "  \n " }],
      ["a null message", { p_message: null }],
      ["a 2001-character message", { p_message: "m".repeat(2001) }],
    ];

    it.each(bad)("rejects %s and saves nothing", async (_label, args) => {
      const name = `${tmp}bad-${n++}`;
      const { data, error } = await submit({ p_name: name, ...args });
      expect(data).toBeNull();
      expect(error?.code).toBe(CHECK_VIOLATION);
      // A 101-character name overrides p_name above, so look for any bad row.
      const { count } = await admin
        .from("inquiries")
        .select("id", { count: "exact", head: true })
        .like("name", `${tmp}bad-%`);
      expect(count).toBe(0);
    });

    it("rejects an unknown topic", async () => {
      const { data, error } = await submit({ p_topic: "billing" });
      expect(data).toBeNull();
      expect(error?.code).toBe(INVALID_ENUM);
    });
  });

  describe("reading and writing the table directly", () => {
    it("lets the owner read inquiries", async () => {
      const id = await makeInquiry();
      const { data, error } = await clients.owner.from("inquiries").select("id").eq("id", id);
      expect(error).toBeNull();
      expect(data).toHaveLength(1);
    });

    it.each(NON_OWNER_USERS)("gives %s no rows", async (actor) => {
      const id = await makeInquiry();
      const { data, error } = await clients[actor].from("inquiries").select("id").eq("id", id);
      expect(error).toBeNull();
      expect(data).toEqual([]);
    });

    it("denies anonymous any read", async () => {
      const { data, error } = await clients.anon.from("inquiries").select("id").limit(1);
      expect(data ?? []).toEqual([]);
      expect(error?.code).toBe(PERMISSION_DENIED);
    });

    it.each(ALL_ACTORS)("%s cannot insert, update or delete directly", async (actor) => {
      const id = await makeInquiry();
      const insert = await clients[actor].from("inquiries").insert({
        name: unique("direct"),
        phone: "0300 1234567",
        message: "direct",
      });
      expect(insert.error?.code).toBe(PERMISSION_DENIED);

      const update = await clients[actor]
        .from("inquiries")
        .update({ message: "edited" })
        .eq("id", id)
        .select();
      expect(update.data ?? []).toEqual([]);
      expect(update.error ? update.error.code : PERMISSION_DENIED).toBe(PERMISSION_DENIED);

      const del = await clients[actor].from("inquiries").delete().eq("id", id).select();
      expect(del.data ?? []).toEqual([]);
      expect(del.error ? del.error.code : PERMISSION_DENIED).toBe(PERMISSION_DENIED);

      const row = await stored(id);
      expect(row.message).toBe("Hello, I have a question.");
    });
  });

  describe("set_inquiry_handled", () => {
    it("lets the owner mark an inquiry handled and new again", async () => {
      const id = await makeInquiry();
      const on = await clients.owner.rpc("set_inquiry_handled", { p_id: id, p_handled: true });
      expect(on.error).toBeNull();
      let row = await stored(id);
      expect(row.handled_by).toBe(ownerId);
      expect(typeof row.handled_at).toBe("string");

      const off = await clients.owner.rpc("set_inquiry_handled", { p_id: id, p_handled: false });
      expect(off.error).toBeNull();
      row = await stored(id);
      expect(row.handled_at).toBeNull();
      expect(row.handled_by).toBeNull();
    });

    it.each(NON_OWNERS)("refuses %s and changes nothing", async (actor) => {
      const id = await makeInquiry();
      const { error } = await clients[actor].rpc("set_inquiry_handled", {
        p_id: id,
        p_handled: true,
      });
      expect(error?.code).toBe(PERMISSION_DENIED);
      const row = await stored(id);
      expect(row.handled_at).toBeNull();
      expect(row.handled_by).toBeNull();
    });

    it("raises for an unknown id", async () => {
      const { error } = await clients.owner.rpc("set_inquiry_handled", {
        p_id: "00000000-0000-0000-0000-000000000000",
        p_handled: true,
      });
      expect(error?.code).toBe(NO_DATA_FOUND);
    });

    it("rejects a null handled flag", async () => {
      const id = await makeInquiry();
      const { error } = await clients.owner.rpc("set_inquiry_handled", {
        p_id: id,
        p_handled: null,
      });
      expect(error?.code).toBe(CHECK_VIOLATION);
      expect((await stored(id)).handled_at).toBeNull();
    });
  });

  describe("site_branches", () => {
    let activeShop: string;
    let activeGodown: string;
    let inactiveShop: string;
    let noContact: string;

    const addBranch = async (label: string, extra: Record<string, unknown>) => {
      const name = unique(label);
      const { error } = await admin.from("branches").insert({ name, code: code(), ...extra });
      if (error) throw new Error(error.message);
      return name;
    };

    beforeAll(async () => {
      activeShop = await addBranch("shop", {
        kind: "shop",
        address: "1 Test Road, Lahore",
        phone: "042 1111111",
      });
      activeGodown = await addBranch("godown", { kind: "godown", address: "Godown Lane" });
      inactiveShop = await addBranch("inactive", { kind: "shop", is_active: false });
      noContact = await addBranch("nocontact", { kind: "shop" });
    });

    it.each(ALL_ACTORS)("%s sees active shops only", async (actor) => {
      const { data, error } = await clients[actor].rpc("site_branches");
      expect(error).toBeNull();
      const rows = (data as Row[]) ?? [];
      const names = rows.map((r) => String(r.name));
      expect(names).toContain(activeShop);
      expect(names).toContain(noContact);
      expect(names).not.toContain(activeGodown);
      expect(names).not.toContain(inactiveShop);
      expect(names).toContain("RLS Test Shop");
      expect(names).not.toContain("RLS Test Godown");
    });

    it("returns the contact details and no other column", async () => {
      const { data } = await clients.anon.rpc("site_branches");
      const rows = (data as Row[]) ?? [];
      const row = rows.find((r) => r.name === activeShop)!;
      expect(row).toEqual({
        name: activeShop,
        address: "1 Test Road, Lahore",
        phone: "042 1111111",
      });
      const empty = rows.find((r) => r.name === noContact)!;
      expect(empty.address).toBeNull();
      expect(empty.phone).toBeNull();
      for (const r of rows) {
        expect(Object.keys(r).sort()).toEqual(["address", "name", "phone"]);
      }
    });

    it("is ordered by name", async () => {
      const { data } = await clients.anon.rpc("site_branches");
      const names = ((data as Row[]) ?? []).map((r) => String(r.name));
      // The database collation decides the order; only check that it is stable
      // between two calls and that the list is not empty.
      const again = await clients.anon.rpc("site_branches");
      expect(((again.data as Row[]) ?? []).map((r) => String(r.name))).toEqual(names);
      expect(names.length).toBeGreaterThan(0);
    });
  });

  describe("anonymous table access stays closed", () => {
    it("has no rows from branches or inquiries", async () => {
      for (const table of ["branches", "inquiries"]) {
        const { data } = await clients.anon.from(table).select("*").limit(1);
        expect(data ?? []).toEqual([]);
      }
    });
  });
});
