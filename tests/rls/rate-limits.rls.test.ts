import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adminClient, ALL_ACTORS, PERMISSION_DENIED, signedInClients, type Actor } from "./helpers";

// Rate limits (014): check_rate_limit and the rate_limit_hits table. Test rows use
// the bucket prefix below and are removed in afterAll (and before the run).

const tmp = "rls-tmp-rate-";
const CHECK_VIOLATION = "23514";

describe("rate limits (014)", () => {
  const admin = adminClient();
  let clients: Record<Actor, SupabaseClient>;
  let n = 0;

  const bucket = () => `${tmp}${Date.now()}-${n++}`;
  const check = (b: string, key: string, limit: number, seconds: number) =>
    admin.rpc("check_rate_limit", { p_bucket: b, p_key_hash: key, p_limit: limit, p_window_seconds: seconds });
  const allowed = async (b: string, key: string, limit = 3, seconds = 600) => {
    const { data, error } = await check(b, key, limit, seconds);
    expect(error).toBeNull();
    return data as boolean;
  };
  const cleanup = async () => {
    await admin.from("rate_limit_hits").delete().like("bucket", `${tmp}%`);
  };

  beforeAll(async () => {
    clients = await signedInClients(ALL_ACTORS);
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
  });

  it.each(ALL_ACTORS)("%s cannot call check_rate_limit or touch the table", async (actor) => {
    const b = bucket();
    const { data, error } = await clients[actor].rpc("check_rate_limit", {
      p_bucket: b,
      p_key_hash: "k",
      p_limit: 1,
      p_window_seconds: 60,
    });
    expect(error?.code).toBe(PERMISSION_DENIED);
    expect(data).toBeNull();

    const read = await clients[actor].from("rate_limit_hits").select("*").limit(1);
    expect(read.error?.code).toBe(PERMISSION_DENIED);
    const write = await clients[actor].from("rate_limit_hits").insert({ bucket: b, key_hash: "k" });
    expect(write.error?.code).toBe(PERMISSION_DENIED);
    const { data: rows } = await admin.from("rate_limit_hits").select("id").eq("bucket", b);
    expect(rows).toEqual([]);
  });

  it("allows up to the limit, then refuses, and a refusal is not counted", async () => {
    const b = bucket();
    expect(await allowed(b, "k", 3)).toBe(true);
    expect(await allowed(b, "k", 3)).toBe(true);
    expect(await allowed(b, "k", 3)).toBe(true);
    expect(await allowed(b, "k", 3)).toBe(false);
    expect(await allowed(b, "k", 3)).toBe(false);
    const { data: rows } = await admin.from("rate_limit_hits").select("id").eq("bucket", b);
    expect(rows).toHaveLength(3);
  });

  it("counts each bucket and each key on its own", async () => {
    const a = bucket();
    const b = bucket();
    expect(await allowed(a, "k", 1)).toBe(true);
    expect(await allowed(a, "k", 1)).toBe(false);
    expect(await allowed(a, "other", 1)).toBe(true);
    expect(await allowed(b, "k", 1)).toBe(true);
  });

  it("does not count hits older than the window", async () => {
    const b = bucket();
    const old = new Date(Date.now() - 120_000).toISOString();
    const { error } = await admin
      .from("rate_limit_hits")
      .insert([1, 2, 3].map(() => ({ bucket: b, key_hash: "k", created_at: old })));
    expect(error).toBeNull();
    expect(await allowed(b, "k", 3, 60)).toBe(true); // the old rows are outside a 60 s window
    expect(await allowed(b, "k", 3, 600)).toBe(false); // but inside a 600 s window (3 old + 1 new)
  });

  it("deletes this bucket's rows older than a day", async () => {
    const b = bucket();
    const stale = new Date(Date.now() - 2 * 86_400_000).toISOString();
    await admin.from("rate_limit_hits").insert({ bucket: b, key_hash: "stale", created_at: stale });
    expect(await allowed(b, "k", 5)).toBe(true);
    const { data: rows } = await admin.from("rate_limit_hits").select("key_hash").eq("bucket", b);
    expect(rows).toEqual([{ key_hash: "k" }]);
  });

  it("counts parallel calls correctly", async () => {
    const b = bucket();
    const results = await Promise.all(Array.from({ length: 8 }, () => allowed(b, "k", 5)));
    expect(results.filter(Boolean)).toHaveLength(5);
    const { data: rows } = await admin.from("rate_limit_hits").select("id").eq("bucket", b);
    expect(rows).toHaveLength(5);
  });

  it.each([
    ["empty bucket", "", "k", 1, 60],
    ["empty key", "b", "", 1, 60],
    ["zero limit", "b", "k", 0, 60],
    ["zero window", "b", "k", 1, 0],
  ] as const)("refuses %s", async (_label, b, key, limit, seconds) => {
    const { data, error } = await check(b, key, limit, seconds);
    expect(data).toBeNull();
    expect(error?.code).toBe(CHECK_VIOLATION);
  });
});
