import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  adminClient,
  ALL_ACTORS,
  NON_OWNER_USERS,
  signedInClients,
  type Actor,
} from "./helpers";

const BUCKET = "product-images";
// 1x1 transparent PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHjyQ2wAAAABJRU5ErkJggg==",
  "base64",
);

describe("product-images storage RLS", () => {
  const admin = adminClient();
  const folder = `rls-tmp-${Date.now()}`;
  const seededPath = `${folder}/seeded.png`;
  let clients: Record<Actor, SupabaseClient>;

  const exists = async (path: string) => {
    const { data } = await admin.storage.from(BUCKET).list(folder);
    return (data ?? []).some((o) => `${folder}/${o.name}` === path);
  };

  beforeAll(async () => {
    clients = await signedInClients(ALL_ACTORS);
    const { error } = await admin.storage
      .from(BUCKET)
      .upload(seededPath, PNG, { contentType: "image/png" });
    if (error) throw new Error(error.message);
  });

  afterAll(async () => {
    const { data } = await admin.storage.from(BUCKET).list(folder);
    const paths = (data ?? []).map((o) => `${folder}/${o.name}`);
    if (paths.length > 0) await admin.storage.from(BUCKET).remove(paths);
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

  describe("upload", () => {
    it("owner can upload", async () => {
      const path = `${folder}/owner.png`;
      const { error } = await clients.owner.storage
        .from(BUCKET)
        .upload(path, PNG, { contentType: "image/png" });
      expect(error).toBeNull();
      expect(await exists(path)).toBe(true);
    });

    it.each([...NON_OWNER_USERS, "anon"] as const)("%s cannot upload", async (actor) => {
      const path = `${folder}/${actor}.png`;
      const { error } = await clients[actor].storage
        .from(BUCKET)
        .upload(path, PNG, { contentType: "image/png" });
      expect(error).not.toBeNull();
      expect(await exists(path)).toBe(false);
    });

    it("owner cannot upload a non-image type", async () => {
      const { error } = await clients.owner.storage
        .from(BUCKET)
        .upload(`${folder}/notes.txt`, Buffer.from("hello"), { contentType: "text/plain" });
      expect(error).not.toBeNull();
    });
  });

  describe("replace and delete", () => {
    it.each([...NON_OWNER_USERS, "anon"] as const)(
      "%s cannot overwrite or remove an image",
      async (actor) => {
        const overwrite = await clients[actor].storage
          .from(BUCKET)
          .upload(seededPath, PNG, { contentType: "image/png", upsert: true });
        expect(overwrite.error).not.toBeNull();

        // Remove reports success with an empty list when RLS hides the row.
        const removal = await clients[actor].storage.from(BUCKET).remove([seededPath]);
        expect(removal.data ?? []).toEqual([]);
        expect(await exists(seededPath)).toBe(true);
      },
    );

    it("owner can overwrite and remove an image", async () => {
      const path = `${folder}/replace-me.png`;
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
  });
});
