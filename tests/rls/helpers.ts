// Helpers for RLS integration tests. Staging only: refuses to run otherwise.
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SEED_USERS, type SeedUser } from "../../scripts/seed-data";

config({ path: ".env.local", quiet: true });

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set in .env.local`);
  return value;
}

const ref = env("STAGING_PROJECT_REF");
const url = env("NEXT_PUBLIC_SUPABASE_URL");
if (new URL(url).hostname !== `${ref}.supabase.co`) {
  throw new Error("RLS tests refuse to run: URL is not the staging project");
}

const clientOptions = {
  auth: { persistSession: false, autoRefreshToken: false },
};

export type UserKey = SeedUser["key"];
export type Actor = UserKey | "anon";

/** Postgres "insufficient_privilege": table grant revoked, or RLS WITH CHECK failed. */
export const PERMISSION_DENIED = "42501";

export const SHOP_NAME = "RLS Test Shop";
export const GODOWN_NAME = "RLS Test Godown";

export function adminClient(): SupabaseClient {
  return createClient(url, env("SUPABASE_SECRET_KEY"), clientOptions);
}

/** A client signed in as the seeded user (or anonymous), subject to RLS. */
export async function clientAs(actor: Actor): Promise<SupabaseClient> {
  const client = createClient(
    url,
    env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    clientOptions,
  );
  if (actor === "anon") return client;

  const seed = SEED_USERS.find((u) => u.key === actor);
  if (!seed) throw new Error(`unknown actor: ${actor}`);
  const { error } = await client.auth.signInWithPassword({
    email: seed.email,
    password: env("RLS_TEST_PASSWORD"),
  });
  if (error) throw new Error(`sign-in as ${actor} failed: ${error.message}`);
  return client;
}

export async function seedUserIds(): Promise<Record<UserKey, string>> {
  const admin = adminClient();
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 200 });
  if (error) throw new Error(`listUsers: ${error.message}`);
  const byEmail = new Map(data.users.map((u) => [u.email, u.id]));
  const ids = {} as Record<UserKey, string>;
  for (const seed of SEED_USERS) {
    const id = byEmail.get(seed.email);
    if (!id) throw new Error(`seed user missing: ${seed.email} (run pnpm db:seed:staging)`);
    ids[seed.key] = id;
  }
  return ids;
}

export async function seedBranchIds(): Promise<{ shop: string; godown: string }> {
  const admin = adminClient();
  const { data, error } = await admin
    .from("branches")
    .select("id, name")
    .in("name", [SHOP_NAME, GODOWN_NAME]);
  if (error) throw new Error(`branches: ${error.message}`);
  const shop = data.find((b) => b.name === SHOP_NAME)?.id;
  const godown = data.find((b) => b.name === GODOWN_NAME)?.id;
  if (!shop || !godown) throw new Error("seed branches missing (run pnpm db:seed:staging)");
  return { shop, godown };
}

/** A throwaway category + product for stock tests (prefix marks them for cleanup). */
export async function createTestProduct(
  prefix: string,
  label: string,
  isActive = true,
  retailPricePaisa = 1000,
): Promise<string> {
  const admin = adminClient();
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const { data: category, error: categoryError } = await admin
    .from("categories")
    .insert({ name: `${prefix}cat-${label}-${stamp}` })
    .select("id")
    .single();
  if (categoryError) throw new Error(categoryError.message);
  const { data: product, error: productError } = await admin
    .from("products")
    .insert({
      name: `${prefix}prod-${label}-${stamp}`,
      category_id: category.id,
      unit: "kg",
      retail_price_paisa: retailPricePaisa,
      is_active: isActive,
    })
    .select("id")
    .single();
  if (productError) throw new Error(productError.message);
  return product.id;
}

/** Slip rows and files of these orders (011); proofs are RESTRICT, so before the orders. */
export async function cleanupOrderSlips(orderIds: string[]): Promise<void> {
  if (orderIds.length === 0) return;
  const admin = adminClient();
  const { data: proofs } = await admin
    .from("payment_proofs")
    .select("storage_path")
    .in("order_id", orderIds);
  // Rows first, then any file in the order folders (also files a refused upload left).
  await admin.from("payment_proofs").delete().in("order_id", orderIds);
  const paths = new Set((proofs ?? []).map((p) => p.storage_path as string));
  for (const id of orderIds) {
    const { data: files } = await admin.storage.from("payment-slips").list(id);
    for (const f of files ?? []) paths.add(`${id}/${f.name}`);
  }
  if (paths.size > 0) await admin.storage.from("payment-slips").remove([...paths]);
}

/** Remove everything a stock test created, children first (all FKs are RESTRICT). */
export async function cleanupTestProducts(prefix: string): Promise<void> {
  const admin = adminClient();
  const { data: products } = await admin
    .from("products")
    .select("id")
    .like("name", `${prefix}%`);
  const ids = (products ?? []).map((p) => p.id);
  if (ids.length > 0) {
    // Invoices that sold these products (004): lines first, then the invoices.
    const { data: items } = await admin
      .from("invoice_items")
      .select("invoice_id")
      .in("product_id", ids);
    const invoiceIds = [...new Set((items ?? []).map((i) => i.invoice_id))];
    if (invoiceIds.length > 0) {
      await admin.from("invoice_items").delete().in("invoice_id", invoiceIds);
      await admin.from("invoices").delete().in("id", invoiceIds);
    }
    // Online orders with these products (009): deleting the order removes its
    // lines and history (cascade).
    const { data: orderLines } = await admin
      .from("order_items")
      .select("order_id")
      .in("product_id", ids);
    const orderIds = [...new Set((orderLines ?? []).map((l) => l.order_id))];
    if (orderIds.length > 0) {
      // Status changes (010) write audit rows keyed by the order id.
      await cleanupOrderSlips(orderIds);
      await admin.from("audit_log").delete().in("entity_id", orderIds);
      await admin.from("orders").delete().in("id", orderIds);
    }
    await admin.from("stock_movements").delete().in("product_id", ids);
    await admin.from("stock_thresholds").delete().in("product_id", ids);
    await admin.from("audit_log").delete().in("entity_id", ids);
  }
  await admin.from("products").delete().like("name", `${prefix}%`);
  await admin.from("categories").delete().like("name", `${prefix}%`);
}

/** Remove test orders by customer-name prefix (lines and history go with them). */
export async function cleanupTestOrders(prefix: string): Promise<void> {
  const admin = adminClient();
  const { data } = await admin.from("orders").select("id").like("customer_name", `${prefix}%`);
  const ids = (data ?? []).map((o) => o.id);
  // Status changes (010) write audit rows keyed by the order id.
  await cleanupOrderSlips(ids);
  if (ids.length > 0) await admin.from("audit_log").delete().in("entity_id", ids);
  await admin.from("orders").delete().like("customer_name", `${prefix}%`);
}

export async function signedInClients(
  actors: readonly Actor[],
): Promise<Record<Actor, SupabaseClient>> {
  const clients = {} as Record<Actor, SupabaseClient>;
  for (const actor of actors) clients[actor] = await clientAs(actor);
  return clients;
}

export const ALL_ACTORS: readonly Actor[] = [
  "owner",
  "manager",
  "cashier",
  "online",
  "inactive",
  "anon",
];
export const NON_OWNER_USERS: readonly UserKey[] = [
  "manager",
  "cashier",
  "online",
  "inactive",
];
