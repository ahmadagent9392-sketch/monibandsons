import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adminClient,
  ALL_ACTORS,
  cleanupTestProducts,
  createTestProduct,
  NON_OWNER_USERS,
  PERMISSION_DENIED,
  seedBranchIds,
  signedInClients,
  type Actor,
} from "./helpers";

const tmp = "rls-tmp-site-";
const CHECK_VIOLATION = "23514";
const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";
const BUCKET = "site-images";
// created_by is NOT NULL (default auth.uid()); the service role has no auth.uid().
const ACTOR = "00000000-0000-0000-0000-000000000001";
// Test rows sort before anything real on staging, so the limits are testable.
const FIRST = -1000;
// 1x1 transparent PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHjyQ2wAAAABJRU5ErkJggg==",
  "base64",
);

type Row = Record<string, unknown>;

const NON_OWNERS = [...NON_OWNER_USERS, "anon"] as const;

describe("website content (008)", () => {
  const admin = adminClient();
  let clients: Record<Actor, SupabaseClient>;

  const banner = (label: string, extra: Row = {}) => ({
    title: `${tmp}${label}`,
    image_path: `banners/${tmp}${label}.png`,
    ...extra,
  });

  const insertBanner = async (label: string, extra: Row = {}) => {
    const { data, error } = await admin
      .from("site_banners")
      .insert(banner(label, extra))
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    return data.id as string;
  };

  const bannerRow = async (id: string) => {
    const { data } = await admin.from("site_banners").select("*").eq("id", id).maybeSingle();
    return data as Row | null;
  };

  const featuredRow = async (productId: string) => {
    const { data } = await admin
      .from("featured_products")
      .select("*")
      .eq("product_id", productId)
      .maybeSingle();
    return data as Row | null;
  };

  const cleanupBanners = () => admin.from("site_banners").delete().like("title", `${tmp}%`);

  beforeAll(async () => {
    clients = await signedInClients(ALL_ACTORS);
    await cleanupBanners();
  });

  afterAll(async () => {
    await cleanupBanners();
    // featured_products rows go with their products (on delete cascade).
    await cleanupTestProducts(tmp);
    const { data } = await admin.storage.from(BUCKET).list(`${tmp}files`);
    const paths = (data ?? []).map((o) => `${tmp}files/${o.name}`);
    if (paths.length > 0) await admin.storage.from(BUCKET).remove(paths);
  });

  describe("site_banners table", () => {
    it("owner can insert, read, update and delete a banner", async () => {
      const { data: created, error } = await clients.owner
        .from("site_banners")
        .insert(banner("owner-crud", { subtitle: "Sub", link_url: "/products", sort_order: 3 }))
        .select("*")
        .single();
      expect(error).toBeNull();
      expect(created).toMatchObject({ is_active: true, sort_order: 3, link_url: "/products" });

      const read = await clients.owner.from("site_banners").select("id").eq("id", created!.id);
      expect(read.data).toHaveLength(1);

      const before = String(created!.updated_at);
      const updated = await clients.owner
        .from("site_banners")
        .update({ is_active: false, title: `${tmp}owner-crud-2` })
        .eq("id", created!.id)
        .select("*")
        .single();
      expect(updated.error).toBeNull();
      expect(updated.data).toMatchObject({ is_active: false, title: `${tmp}owner-crud-2` });
      expect(new Date(String(updated.data!.updated_at)).getTime()).toBeGreaterThan(
        new Date(before).getTime(),
      );

      const removed = await clients.owner
        .from("site_banners")
        .delete()
        .eq("id", created!.id)
        .select("id");
      expect(removed.error).toBeNull();
      expect(removed.data).toHaveLength(1);
      expect(await bannerRow(created!.id)).toBeNull();
    });

    describe.each(NON_OWNERS)("%s", (actor) => {
      let id: string;
      beforeAll(async () => {
        id = await insertBanner(`guarded-${actor}`, { sort_order: 500 });
      });

      it("reads no banner rows", async () => {
        const { data, error } = await clients[actor].from("site_banners").select("*");
        if (error) expect(error.code).toBe(PERMISSION_DENIED);
        else expect(data).toEqual([]);
      });

      it("cannot insert a banner", async () => {
        const { error } = await clients[actor]
          .from("site_banners")
          .insert(banner(`by-${actor}`));
        expect(error?.code).toBe(PERMISSION_DENIED);
        const { data } = await admin
          .from("site_banners")
          .select("id")
          .eq("title", `${tmp}by-${actor}`);
        expect(data).toEqual([]);
      });

      it("cannot update or delete a banner", async () => {
        const update = await clients[actor]
          .from("site_banners")
          .update({ title: `${tmp}hacked` })
          .eq("id", id);
        if (update.error) expect(update.error.code).toBe(PERMISSION_DENIED);
        const removal = await clients[actor].from("site_banners").delete().eq("id", id);
        if (removal.error) expect(removal.error.code).toBe(PERMISSION_DENIED);
        expect((await bannerRow(id))?.title).toBe(`${tmp}guarded-${actor}`);
      });
    });

    describe("checks", () => {
      it.each([
        ["/"],
        ["/products"],
        ["/categories/pipes?page=2#top"],
        ["https://example.com"],
        ["https://example.com/a/b?c=d"],
        ["/" + "a".repeat(499)],
      ])("accepts the link %s", async (link) => {
        const { error } = await clients.owner
          .from("site_banners")
          .insert(banner(`link-ok-${Math.random().toString(36).slice(2, 8)}`, { link_url: link }));
        expect(error).toBeNull();
      });

      it.each([
        ["empty", ""],
        ["http", "http://example.com"],
        ["javascript", "javascript:alert(1)"],
        ["protocol-relative", "//evil.example"],
        ["backslash host", "/\\evil.example"],
        ["backslash in path", "/a\\b"],
        ["space", "/my products"],
        ["tab", "/a\tb"],
        ["no leading slash", "products"],
        ["https with no host", "https://"],
        ["https with an empty host", "https:///evil"],
        ["upper-case scheme", "HTTPS://example.com"],
        ["data", "data:text/html,hi"],
        ["over 500 characters", "/" + "a".repeat(500)],
      ])("rejects the link: %s", async (_label, link) => {
        const title = `${tmp}link-bad-${Math.random().toString(36).slice(2, 8)}`;
        const { error } = await clients.owner
          .from("site_banners")
          .insert({ title, image_path: "banners/x.png", link_url: link });
        expect(error?.code).toBe(CHECK_VIOLATION);
        const { data } = await admin.from("site_banners").select("id").eq("title", title);
        expect(data).toEqual([]);
      });

      it("accepts an 80-character title and a 200-character subtitle", async () => {
        const title = tmp + "t".repeat(80 - tmp.length);
        const { error } = await clients.owner
          .from("site_banners")
          .insert({ title, subtitle: "s".repeat(200), image_path: "banners/x.png" });
        expect(error).toBeNull();
      });

      it.each([
        ["an empty title", { title: "" }],
        ["a blank title", { title: "   " }],
        ["an 81-character title", { title: tmp + "t".repeat(81 - tmp.length) }],
        ["an empty subtitle", { subtitle: "" }],
        ["a blank subtitle", { subtitle: "  " }],
        ["a 201-character subtitle", { subtitle: "s".repeat(201) }],
        ["an empty image path", { image_path: "" }],
        ["a 301-character image path", { image_path: "p".repeat(301) }],
        ["sort order 1001", { sort_order: 1001 }],
        ["sort order -1001", { sort_order: -1001 }],
      ])("rejects %s", async (_label, extra) => {
        const { error } = await clients.owner
          .from("site_banners")
          .insert({ ...banner(`bad-${Math.random().toString(36).slice(2, 8)}`), ...extra });
        expect(error?.code).toBe(CHECK_VIOLATION);
      });

      it("requires a title and an image path", async () => {
        const noImage = await clients.owner.from("site_banners").insert({ title: `${tmp}noimg` });
        expect(noImage.error).not.toBeNull();
        const noTitle = await clients.owner
          .from("site_banners")
          .insert({ image_path: "banners/x.png" });
        expect(noTitle.error).not.toBeNull();
      });

      it("accepts the sort order bounds", async () => {
        for (const sort_order of [-1000, 1000]) {
          const { error } = await clients.owner
            .from("site_banners")
            .insert(banner(`bound-${sort_order}`, { sort_order, is_active: false }));
          expect(error).toBeNull();
        }
      });
    });
  });

  describe("site_banners_public", () => {
    const labels = ["b0", "b1", "b2", "b3", "b4", "b5"];

    beforeAll(async () => {
      // Remove the active banners the checks above created, so only these count.
      await cleanupBanners();
      // Inserted out of order on purpose; one inactive banner sorts first.
      await insertBanner("off", { sort_order: FIRST, is_active: false });
      for (const [i, label] of [...labels].reverse().entries()) {
        await insertBanner(label, {
          sort_order: FIRST + labels.length - 1 - i,
          subtitle: label === "b1" ? "With subtitle" : null,
          link_url: label === "b2" ? "https://example.com" : null,
        });
      }
    });

    it.each(ALL_ACTORS)("%s gets at most 5 active banners in sort order", async (actor) => {
      const { data, error } = await clients[actor].rpc("site_banners_public");
      expect(error).toBeNull();
      const rows = (data as Row[]) ?? [];
      expect(rows.map((r) => r.title)).toEqual(labels.slice(0, 5).map((l) => `${tmp}${l}`));
    });

    it("returns exactly the public columns", async () => {
      const { data } = await clients.anon.rpc("site_banners_public");
      const rows = data as Row[];
      expect(Object.keys(rows[0]).sort()).toEqual(
        ["id", "image_path", "link_url", "subtitle", "title"].sort(),
      );
      expect(rows[1]).toMatchObject({ subtitle: "With subtitle", link_url: null });
      expect(rows[2]).toMatchObject({ subtitle: null, link_url: "https://example.com" });
    });

    it("ties on sort order go to the older banner", async () => {
      const older = await insertBanner("tie-old", { sort_order: FIRST - 0 });
      const newer = await insertBanner("tie-new", { sort_order: FIRST - 0 });
      const { data } = await clients.anon.rpc("site_banners_public");
      const ids = (data as Row[]).map((r) => r.id);
      expect(ids.indexOf(older)).toBeLessThan(ids.indexOf(newer));
      await admin.from("site_banners").delete().in("id", [older, newer]);
    });

    it("shows a banner after it is switched on and hides it when switched off", async () => {
      const { data: off } = await admin
        .from("site_banners")
        .select("id")
        .eq("title", `${tmp}off`)
        .single();
      await admin.from("site_banners").update({ is_active: true }).eq("id", off!.id);
      const shown = await clients.anon.rpc("site_banners_public");
      expect((shown.data as Row[])[0].id).toBe(off!.id);
      await admin.from("site_banners").update({ is_active: false }).eq("id", off!.id);
      const hidden = await clients.anon.rpc("site_banners_public");
      expect((hidden.data as Row[]).map((r) => r.id)).not.toContain(off!.id);
    });
  });

  describe("featured_products", () => {
    let product: string;
    let other: string;

    beforeAll(async () => {
      product = await createTestProduct(tmp, "feat-crud");
      other = await createTestProduct(tmp, "feat-guard");
      const { error } = await admin
        .from("featured_products")
        .insert({ product_id: other, sort_order: 900 });
      if (error) throw new Error(error.message);
    });

    it("owner can add, reorder and remove a featured product", async () => {
      const added = await clients.owner
        .from("featured_products")
        .insert({ product_id: product, sort_order: 4 })
        .select("*")
        .single();
      expect(added.error).toBeNull();
      expect(added.data).toMatchObject({ product_id: product, sort_order: 4 });

      const moved = await clients.owner
        .from("featured_products")
        .update({ sort_order: -2 })
        .eq("product_id", product)
        .select("sort_order")
        .single();
      expect(moved.error).toBeNull();
      expect(moved.data?.sort_order).toBe(-2);

      const removed = await clients.owner
        .from("featured_products")
        .delete()
        .eq("product_id", product)
        .select("product_id");
      expect(removed.data).toHaveLength(1);
      expect(await featuredRow(product)).toBeNull();
    });

    it("refuses the same product twice (23505)", async () => {
      const { error } = await clients.owner
        .from("featured_products")
        .insert({ product_id: other, sort_order: 1 });
      expect(error?.code).toBe(UNIQUE_VIOLATION);
      expect((await featuredRow(other))?.sort_order).toBe(900);
    });

    it("refuses an unknown product (23503)", async () => {
      const { error } = await clients.owner
        .from("featured_products")
        .insert({ product_id: "00000000-0000-0000-0000-00000000dead" });
      expect(error?.code).toBe(FOREIGN_KEY_VIOLATION);
    });

    it.each([1001, -1001])("refuses sort order %s", async (sort_order) => {
      const { error } = await clients.owner
        .from("featured_products")
        .update({ sort_order })
        .eq("product_id", other);
      expect(error?.code).toBe(CHECK_VIOLATION);
    });

    describe.each(NON_OWNERS)("%s", (actor) => {
      it("reads no featured rows", async () => {
        const { data, error } = await clients[actor].from("featured_products").select("*");
        if (error) expect(error.code).toBe(PERMISSION_DENIED);
        else expect(data).toEqual([]);
      });

      it("cannot add, reorder or remove a featured product", async () => {
        const insert = await clients[actor]
          .from("featured_products")
          .insert({ product_id: product, sort_order: 0 });
        expect(insert.error?.code).toBe(PERMISSION_DENIED);
        expect(await featuredRow(product)).toBeNull();

        const update = await clients[actor]
          .from("featured_products")
          .update({ sort_order: 1 })
          .eq("product_id", other);
        if (update.error) expect(update.error.code).toBe(PERMISSION_DENIED);
        const removal = await clients[actor]
          .from("featured_products")
          .delete()
          .eq("product_id", other);
        if (removal.error) expect(removal.error.code).toBe(PERMISSION_DENIED);
        expect((await featuredRow(other))?.sort_order).toBe(900);
      });
    });
  });

  describe("catalog_featured", () => {
    const visible: string[] = [];
    let hiddenProduct: string;
    let hiddenCategory: string;
    let notFeatured: string;
    let shop: string;

    const nameOf = async (id: string) => {
      const { data } = await admin.from("products").select("name").eq("id", id).single();
      return String(data!.name);
    };

    beforeAll(async () => {
      ({ shop } = await seedBranchIds());
      for (let i = 0; i < 9; i++) visible.push(await createTestProduct(tmp, `cf-${i}`));
      hiddenProduct = await createTestProduct(tmp, "cf-inactive", false);
      hiddenCategory = await createTestProduct(tmp, "cf-hiddencat");
      notFeatured = await createTestProduct(tmp, "cf-notfeatured");

      const { data: cat } = await admin
        .from("products")
        .select("category_id")
        .eq("id", hiddenCategory)
        .single();
      await admin.from("categories").update({ is_active: false }).eq("id", cat!.category_id);

      // In stock for the first one only.
      const { error: moveError } = await admin.from("stock_movements").insert({
        branch_id: shop,
        product_id: visible[0],
        type: "purchase",
        quantity: 2,
        created_by: ACTOR,
      });
      if (moveError) throw new Error(moveError.message);

      // Hidden ones sort first, so they would take a place if they were counted.
      const rows = [
        { product_id: hiddenProduct, sort_order: FIRST },
        { product_id: hiddenCategory, sort_order: FIRST },
        ...visible.map((id, i) => ({ product_id: id, sort_order: FIRST + 1 + i })),
      ];
      // Insert in reverse so the order cannot come from insertion order.
      const { error } = await admin.from("featured_products").insert(rows.reverse());
      if (error) throw new Error(error.message);
    });

    it.each(ALL_ACTORS)("%s gets at most 8 visible featured products in order", async (actor) => {
      const { data, error } = await clients[actor].rpc("catalog_featured");
      expect(error).toBeNull();
      const rows = (data as Row[]) ?? [];
      expect(rows.map((r) => r.id)).toEqual(visible.slice(0, 8));
    });

    it("leaves out inactive products, inactive categories and unfeatured products", async () => {
      const { data } = await clients.anon.rpc("catalog_featured");
      const ids = (data as Row[]).map((r) => r.id);
      for (const id of [hiddenProduct, hiddenCategory, notFeatured]) {
        expect(ids).not.toContain(id);
      }
    });

    it("returns the catalogue card fields only, with in_stock", async () => {
      const { data } = await clients.anon.rpc("catalog_featured");
      const rows = data as Row[];
      expect(Object.keys(rows[0]).sort()).toEqual(
        ["category_name", "category_slug", "id", "image_path", "in_stock", "name",
          "retail_price_paisa", "slug", "unit"].sort(),
      );
      expect(rows[0]).toMatchObject({ name: await nameOf(visible[0]), in_stock: true });
      expect(rows[1].in_stock).toBe(false);
      expect(Number(rows[0].retail_price_paisa)).toBe(1000);
    });

    it("shows a hidden product again when it is reactivated", async () => {
      await admin.from("products").update({ is_active: true }).eq("id", hiddenProduct);
      const { data } = await clients.anon.rpc("catalog_featured");
      expect((data as Row[])[0].id).toBe(hiddenProduct);
      await admin.from("products").update({ is_active: false }).eq("id", hiddenProduct);
    });
  });

  describe("site-images storage", () => {
    const folder = `${tmp}files`;
    const seededPath = `${folder}/seeded.png`;

    const exists = async (path: string) => {
      const { data } = await admin.storage.from(BUCKET).list(folder);
      return (data ?? []).some((o) => `${folder}/${o.name}` === path);
    };

    beforeAll(async () => {
      const { error } = await admin.storage
        .from(BUCKET)
        .upload(seededPath, PNG, { contentType: "image/png", upsert: true });
      if (error) throw new Error(error.message);
    });

    it("the bucket is public with a 2 MB limit and image types only", async () => {
      const { data, error } = await admin.storage.getBucket(BUCKET);
      expect(error).toBeNull();
      expect(data?.public).toBe(true);
      expect(data?.file_size_limit).toBe(2097152);
      expect(data?.allowed_mime_types).toEqual(["image/jpeg", "image/png", "image/webp"]);
    });

    it("anyone, even anonymous, can fetch an image by its public URL", async () => {
      const { data } = clients.anon.storage.from(BUCKET).getPublicUrl(seededPath);
      const response = await fetch(data.publicUrl);
      expect(response.status).toBe(200);
    });

    it("owner can upload, overwrite and remove an image", async () => {
      const path = `${folder}/owner.png`;
      const first = await clients.owner.storage
        .from(BUCKET)
        .upload(path, PNG, { contentType: "image/png" });
      expect(first.error).toBeNull();
      const second = await clients.owner.storage
        .from(BUCKET)
        .upload(path, PNG, { contentType: "image/png", upsert: true });
      expect(second.error).toBeNull();
      const removal = await clients.owner.storage.from(BUCKET).remove([path]);
      expect(removal.error).toBeNull();
      expect(await exists(path)).toBe(false);
    });

    it("owner cannot upload a non-image type", async () => {
      const { error } = await clients.owner.storage
        .from(BUCKET)
        .upload(`${folder}/notes.txt`, Buffer.from("hello"), { contentType: "text/plain" });
      expect(error).not.toBeNull();
      expect(await exists(`${folder}/notes.txt`)).toBe(false);
    });

    it.each(NON_OWNERS)("%s cannot upload, overwrite or remove", async (actor) => {
      const path = `${folder}/${actor}.png`;
      const upload = await clients[actor].storage
        .from(BUCKET)
        .upload(path, PNG, { contentType: "image/png" });
      expect(upload.error).not.toBeNull();
      expect(await exists(path)).toBe(false);

      const overwrite = await clients[actor].storage
        .from(BUCKET)
        .upload(seededPath, PNG, { contentType: "image/png", upsert: true });
      expect(overwrite.error).not.toBeNull();

      // Remove reports success with an empty list when RLS hides the row.
      const removal = await clients[actor].storage.from(BUCKET).remove([seededPath]);
      expect(removal.data ?? []).toEqual([]);
      expect(await exists(seededPath)).toBe(true);
    });
  });

  describe("tables stay closed to anonymous visitors", () => {
    it.each(["site_banners", "featured_products", "products", "categories"])(
      "%s",
      async (table) => {
        const { data, error } = await clients.anon.from(table).select("*").limit(1);
        if (error) expect(error.code).toBe(PERMISSION_DENIED);
        else expect(data).toEqual([]);
      },
    );
  });
});
