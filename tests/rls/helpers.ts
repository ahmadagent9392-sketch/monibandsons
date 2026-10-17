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
