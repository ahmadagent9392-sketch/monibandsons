import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getAdminEnv } from "@/lib/env";

// Secret-key client: BYPASSES RLS. Server-only, and only for Auth admin
// operations (create/ban/delete users). Every caller must check the caller's
// role first (requireRole) and must not use this for ordinary table reads/writes.
export function createAdminClient() {
  const env = getAdminEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
