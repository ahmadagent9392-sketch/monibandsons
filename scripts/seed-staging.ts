// Seeds the STAGING project with 2 branches and 5 test users (idempotent).
// Run: pnpm db:seed:staging
// Uses the Supabase API with the secret key (bypasses RLS on purpose; this is
// seeding). Never prints secrets.
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { SEED_BRANCHES, SEED_USERS } from "./seed-data";

config({ path: ".env.local", quiet: true });

function fail(message: string): never {
  console.error(`ABORT: ${message}`);
  process.exit(1);
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) fail(`${name} is not set in .env.local`);
  return value;
}

async function main() {
  const ref = requireEnv("STAGING_PROJECT_REF");
  const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
  const secretKey = requireEnv("SUPABASE_SECRET_KEY");
  const password = requireEnv("RLS_TEST_PASSWORD");

  // Guard: only ever seed the staging project.
  if (new URL(url).hostname !== `${ref}.supabase.co`) {
    fail("NEXT_PUBLIC_SUPABASE_URL does not belong to STAGING_PROJECT_REF");
  }

  const admin = createClient(url, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Branches
  const { data: branchRows, error: branchError } = await admin
    .from("branches")
    .upsert(
      SEED_BRANCHES.map((b) => ({
        name: b.name,
        code: b.code,
        kind: b.kind,
        is_active: true,
      })),
      { onConflict: "name" },
    )
    .select("id, name");
  if (branchError) fail(`branches: ${branchError.message}`);
  const branchIdByName = new Map(branchRows.map((b) => [b.name, b.id]));

  // Existing auth users, by email
  const existing = new Map<string, string>();
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 200,
    });
    if (error) fail(`listUsers: ${error.message}`);
    for (const u of data.users) if (u.email) existing.set(u.email, u.id);
    if (data.users.length < 200) break;
  }

  const userIds: string[] = [];
  for (const seed of SEED_USERS) {
    let userId = existing.get(seed.email);
    if (userId) {
      const { error } = await admin.auth.admin.updateUserById(userId, {
        password,
        email_confirm: true,
        ban_duration: "none",
      });
      if (error) fail(`update ${seed.email}: ${error.message}`);
    } else {
      const { data, error } = await admin.auth.admin.createUser({
        email: seed.email,
        password,
        email_confirm: true,
      });
      if (error) fail(`create ${seed.email}: ${error.message}`);
      userId = data.user.id;
    }
    userIds.push(userId);

    const { error: profileError } = await admin.from("staff_profiles").upsert(
      {
        user_id: userId,
        full_name: seed.fullName,
        role: seed.role,
        is_active: seed.isActive,
      },
      { onConflict: "user_id" },
    );
    if (profileError) fail(`profile ${seed.email}: ${profileError.message}`);
  }

  // Branch links: reset for the seeded users, then insert.
  const { error: deleteError } = await admin
    .from("staff_branches")
    .delete()
    .in("user_id", userIds);
  if (deleteError) fail(`staff_branches delete: ${deleteError.message}`);

  const links = SEED_USERS.flatMap((seed, i) =>
    seed.branches.map((name) => {
      const branchId = branchIdByName.get(name);
      if (!branchId) fail(`unknown seed branch: ${name}`);
      return { user_id: userIds[i], branch_id: branchId };
    }),
  );
  if (links.length > 0) {
    const { error } = await admin.from("staff_branches").insert(links);
    if (error) fail(`staff_branches insert: ${error.message}`);
  }

  console.log(`Seeded staging project ${ref}:`);
  console.log(`  branches: ${branchRows.length}`);
  for (const seed of SEED_USERS) {
    console.log(
      `  ${seed.email}  role=${seed.role}  active=${seed.isActive}  branches=${seed.branches.length}`,
    );
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : "seed failed");
  process.exit(1);
});
