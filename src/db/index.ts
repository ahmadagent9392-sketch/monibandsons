import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { getServerEnv } from "@/lib/env";

// Direct connection: BYPASSES RLS. Use only in trusted server-only code
// (seeding, server actions that call RPCs and check the caller's role).
const client = postgres(getServerEnv().DATABASE_URL, { prepare: false });

export const db = drizzle(client);
