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

const tmp = "rls-tmp-catpub-";
const CHECK_VIOLATION = "23514";
const UNIQUE_VIOLATION = "23505";
// created_by is NOT NULL (default auth.uid()); the service role has no auth.uid().
const ACTOR = "00000000-0000-0000-0000-000000000001";
const WORD = "qxzvword"; // appears only in the test products below

type Row = Record<string, unknown>;

describe("public catalogue functions", () => {
  const admin = adminClient();
  let clients: Record<Actor, SupabaseClient>;
  let shop: string;
  let godown: string;
  let inactiveBranch: string;
  let noStock: string;
  let atShop: string;
  let atGodown: string;
  let atInactive: string;
  let soldOut: string;
  let hidden: string; // is_active = false
  let hiddenCategory: string; // product is active, its category is not
  let described: string; // WORD only in the description
  let categorySlug: string;

  const move = async (branch: string, product: string, type: string, quantity: number) => {
    const { error } = await admin
      .from("stock_movements")
      .insert({ branch_id: branch, product_id: product, type, quantity, created_by: ACTOR });
    if (error) throw new Error(error.message);
  };

  const search = (actor: Actor, args: Record<string, unknown> = {}) =>
    clients[actor].rpc("catalog_search", { p_query: WORD, ...args });

  const product = async (id: string) => {
    const { data, error } = await admin
      .from("products")
      .select("name, slug, category_id")
      .eq("id", id)
      .single();
    if (error) throw new Error(error.message);
    return data;
  };

  const bySlug = async (actor: Actor, id: string) => {
    const { slug } = await product(id);
    const { data, error } = await clients[actor].rpc("catalog_product", { p_slug: slug });
    expect(error).toBeNull();
    return (data as Row[]) ?? [];
  };

  beforeAll(async () => {
    clients = await signedInClients(ALL_ACTORS);
    ({ shop, godown } = await seedBranchIds());

    const { data: branch, error: branchError } = await admin
      .from("branches")
      .insert({
        name: `${tmp}branch-${Date.now()}`,
        code: `T${Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, "0")}`,
        kind: "shop",
        is_active: false,
      })
      .select("id")
      .single();
    if (branchError) throw new Error(branchError.message);
    inactiveBranch = branch.id;

    noStock = await createTestProduct(tmp, `${WORD}-nostock`);
    atShop = await createTestProduct(tmp, `${WORD}-shop`);
    atGodown = await createTestProduct(tmp, `${WORD}-godown`);
    atInactive = await createTestProduct(tmp, `${WORD}-inactivebranch`);
    soldOut = await createTestProduct(tmp, `${WORD}-soldout`);
    hidden = await createTestProduct(tmp, `${WORD}-hidden`, false);
    hiddenCategory = await createTestProduct(tmp, `${WORD}-hiddencat`);
    described = await createTestProduct(tmp, "described");

    await move(shop, atShop, "purchase", 5);
    await move(godown, atGodown, "purchase", 2.5);
    await move(inactiveBranch, atInactive, "purchase", 9);
    await move(shop, soldOut, "purchase", 3);
    await move(shop, soldOut, "sale", -3);
    await move(shop, hidden, "purchase", 4);
    // A product is not "in stock" through a positive branch and a negative one
    // cancelling out across branches: stock is counted per branch.
    await move(shop, hiddenCategory, "purchase", 1);

    const { error: descError } = await admin
      .from("products")
      .update({ description: `Contains the ${WORD.toUpperCase()} marker, 100% real_deal` })
      .eq("id", described);
    if (descError) throw new Error(descError.message);

    const { category_id } = await product(hiddenCategory);
    const { error: catError } = await admin
      .from("categories")
      .update({ is_active: false })
      .eq("id", category_id);
    if (catError) throw new Error(catError.message);

    const { category_id: liveCategory } = await product(atShop);
    const { data: cat } = await admin.from("categories").select("slug").eq("id", liveCategory).single();
    categorySlug = cat!.slug;
  });

  afterAll(async () => {
    await cleanupTestProducts(tmp);
    await admin.from("branches").delete().like("name", `${tmp}%`);
  });

  describe.each(ALL_ACTORS)("%s", (actor) => {
    it("can call all three functions without error", async () => {
      const a = await clients[actor].rpc("catalog_categories");
      const b = await search(actor);
      const c = await clients[actor].rpc("catalog_product", { p_slug: "no-such-product" });
      expect(a.error).toBeNull();
      expect(b.error).toBeNull();
      expect(c.error).toBeNull();
      expect(c.data).toEqual([]);
    });

    it("sees the active products and none of the hidden ones", async () => {
      const { data } = await search(actor);
      const names = ((data as Row[]) ?? []).map((r) => String(r.name));
      for (const id of [noStock, atShop, atGodown, atInactive, soldOut]) {
        const { name } = await product(id);
        expect(names).toContain(name);
      }
      for (const id of [hidden, hiddenCategory]) {
        const { name } = await product(id);
        expect(names).not.toContain(name);
      }
    });

    it("never returns a quantity, branch or staff column", async () => {
      const { data } = await search(actor);
      const rows = (data as Row[]) ?? [];
      expect(rows.length).toBeGreaterThan(0);
      const allowed = new Set([
        "id", "slug", "name", "unit", "retail_price_paisa", "image_path",
        "category_slug", "category_name", "in_stock", "total_count",
      ]);
      for (const row of rows) {
        for (const key of Object.keys(row)) expect(allowed.has(key)).toBe(true);
      }
      const detail = await bySlug(actor, atShop);
      expect(Object.keys(detail[0]).sort()).toEqual(
        ["category_name", "category_slug", "description", "id", "image_path", "in_stock",
          "name", "retail_price_paisa", "slug", "unit"].sort(),
      );
    });
  });

  describe("in stock (D1)", () => {
    const flag = async (id: string) => (await bySlug("anon", id))[0]?.in_stock;

    it("is false with no movements", async () => expect(await flag(noStock)).toBe(false));
    it("is true with stock at a shop", async () => expect(await flag(atShop)).toBe(true));
    it("is true with stock at a godown only", async () => expect(await flag(atGodown)).toBe(true));
    it("is false with stock only at an inactive branch", async () =>
      expect(await flag(atInactive)).toBe(false));
    it("is false once sold down to 0", async () => expect(await flag(soldOut)).toBe(false));

    it("agrees between the list and the detail page", async () => {
      const { data } = await search("anon");
      const rows = (data as Row[]) ?? [];
      for (const id of [noStock, atShop, atGodown, atInactive, soldOut]) {
        const { name } = await product(id);
        expect(rows.find((r) => r.name === name)?.in_stock).toBe(await flag(id));
      }
    });
  });

  describe("hidden products", () => {
    it("gives no detail for an inactive product or one in an inactive category", async () => {
      for (const actor of ALL_ACTORS) {
        expect(await bySlug(actor, hidden)).toEqual([]);
        expect(await bySlug(actor, hiddenCategory)).toEqual([]);
      }
    });

    it("leaves the inactive category out of the category list", async () => {
      const { data } = await clients.anon.rpc("catalog_categories");
      const rows = (data as Row[]) ?? [];
      const { category_id } = await product(hiddenCategory);
      const { data: cat } = await admin.from("categories").select("slug").eq("id", category_id).single();
      expect(rows.map((r) => r.slug)).not.toContain(cat!.slug);
      expect(rows.map((r) => r.slug)).toContain(categorySlug);
      for (const row of rows) expect(Number(row.product_count)).toBeGreaterThan(0);
    });

    it("hides a product again after it is deactivated", async () => {
      await admin.from("products").update({ is_active: false }).eq("id", atShop);
      expect(await bySlug("anon", atShop)).toEqual([]);
      await admin.from("products").update({ is_active: true }).eq("id", atShop);
      expect(await bySlug("anon", atShop)).toHaveLength(1);
    });
  });

  describe("search", () => {
    it("matches ignoring case", async () => {
      const lower = await search("anon", { p_query: WORD });
      const upper = await search("anon", { p_query: WORD.toUpperCase() });
      expect((lower.data as Row[]).length).toBe(5 + 1); // five by name, one by description
      expect((upper.data as Row[]).length).toBe((lower.data as Row[]).length);
    });

    it("matches the description as well as the name", async () => {
      const { data } = await search("anon");
      const { name } = await product(described);
      expect((data as Row[]).map((r) => r.name)).toContain(name);
    });

    it("treats % and _ as plain characters", async () => {
      const percent = await search("anon", { p_query: "100%" });
      expect((percent.data as Row[]).map((r) => r.id)).toEqual([described]);
      const underscore = await search("anon", { p_query: "real_deal" });
      expect((underscore.data as Row[]).map((r) => r.id)).toEqual([described]);
      const wildcard = await search("anon", { p_query: "100%l" }); // would match "100% real" as a wildcard
      expect((wildcard.data as Row[]).length).toBe(0);
      const single = await search("anon", { p_query: "real_dea_" });
      expect((single.data as Row[]).length).toBe(0);
      const backslash = await search("anon", { p_query: "\\" });
      expect(backslash.error).toBeNull();
    });

    it("treats empty, blank and null text as no filter", async () => {
      for (const q of [null, "", "   "]) {
        const { data, error } = await clients.anon.rpc("catalog_search", { p_query: q });
        expect(error).toBeNull();
        expect((data as Row[]).length).toBeGreaterThan(0);
      }
    });

    it("accepts 100 characters and rejects 101", async () => {
      const ok = await search("anon", { p_query: "a".repeat(100) });
      expect(ok.error).toBeNull();
      const bad = await search("anon", { p_query: "a".repeat(101) });
      expect(bad.error?.code).toBe(CHECK_VIOLATION);
    });

    it("filters by category slug", async () => {
      const inCategory = await search("anon", { p_query: null, p_category_slug: categorySlug });
      const rows = inCategory.data as Row[];
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) expect(row.category_slug).toBe(categorySlug);
      const unknown = await search("anon", { p_query: null, p_category_slug: "no-such-category" });
      expect(unknown.data).toEqual([]);
    });

    it("pages in a stable order with one total", async () => {
      const all = (await search("anon")).data as Row[];
      const total = Number(all[0].total_count);
      expect(total).toBe(all.length);
      const first = (await search("anon", { p_limit: 2, p_offset: 0 })).data as Row[];
      const second = (await search("anon", { p_limit: 2, p_offset: 2 })).data as Row[];
      expect(first).toHaveLength(2);
      expect(Number(first[0].total_count)).toBe(total);
      expect(second.map((r) => r.id)).not.toEqual(first.map((r) => r.id));
      expect([...first, ...second].map((r) => r.id)).toEqual(all.slice(0, 4).map((r) => r.id));
      const past = (await search("anon", { p_offset: 1000 })).data as Row[];
      expect(past).toEqual([]);
    });

    it.each([
      ["limit 0", { p_limit: 0 }],
      ["limit 49", { p_limit: 49 }],
      ["negative limit", { p_limit: -1 }],
      ["negative offset", { p_offset: -1 }],
      ["offset over 100000", { p_offset: 100001 }],
    ])("rejects %s", async (_label, args) => {
      const { error } = await search("anon", args);
      expect(error?.code).toBe(CHECK_VIOLATION);
    });

    it("accepts the limit bounds 1 and 48", async () => {
      expect((await search("anon", { p_limit: 1 })).error).toBeNull();
      expect((await search("anon", { p_limit: 48 })).error).toBeNull();
    });
  });

  describe("slugs", () => {
    it("are lower case, dashed and match the name", async () => {
      const { name, slug } = await product(atShop);
      expect(slug).toBe(
        name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""),
      );
      expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    });

    it("change with the name and cannot be written directly", async () => {
      const { error } = await admin.from("products").update({ slug: "hand-written" }).eq("id", atShop);
      expect(error).not.toBeNull();
    });

    it("clash for two similar names (23505)", async () => {
      const { name, category_id } = await product(atShop);
      const { error } = await admin.from("products").insert({
        name: name.toUpperCase().replace(/-/g, "  "),
        category_id,
        unit: "pcs",
        retail_price_paisa: 100,
      });
      expect(error?.code).toBe(UNIQUE_VIOLATION);
    });

    it("reject a name with no letters or digits", async () => {
      const { category_id } = await product(atShop);
      const { error } = await admin.from("products").insert({
        name: "!!! ???",
        category_id,
        unit: "pcs",
        retail_price_paisa: 100,
      });
      expect(error?.code).toBe(CHECK_VIOLATION);
      const cat = await admin.from("categories").insert({ name: "--" });
      expect(cat.error?.code).toBe(CHECK_VIOLATION);
    });
  });

  describe("tables stay closed to anonymous visitors", () => {
    it.each(["products", "categories", "stock_movements", "stock_thresholds", "branches", "invoices"])(
      "%s",
      async (table) => {
        const { data, error } = await clients.anon.from(table).select("*").limit(1);
        // Either the grant is revoked (42501) or RLS returns no rows.
        if (error) expect(error.code).toBe(PERMISSION_DENIED);
        else expect(data).toEqual([]);
      },
    );

    it("the in-stock helper is not callable from the API", async () => {
      const { error } = await clients.anon.rpc("product_in_stock", { p_product_id: atShop });
      expect(error).not.toBeNull();
    });

    it("stock_on_hand stays closed", async () => {
      const { data, error } = await clients.anon.from("stock_on_hand").select("*").limit(1);
      if (error) expect(error.code).toBe(PERMISSION_DENIED);
      else expect(data).toEqual([]);
    });
  });
});
