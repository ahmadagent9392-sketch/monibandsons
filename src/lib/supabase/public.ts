import { createClient } from "@supabase/supabase-js";
import { getPublicEnv } from "@/lib/env";

// Anonymous Supabase client: publishable key, no cookies, no session. It is safe
// inside `'use cache'` because it reads nothing per user. The public website uses
// it only to call the catalogue functions (006); anonymous visitors have no
// table access.
export function createPublicClient() {
  const env = getPublicEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
