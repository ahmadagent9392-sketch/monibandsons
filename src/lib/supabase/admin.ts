import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getAdminEnv } from "@/lib/env";

// Secret-key client: BYPASSES RLS. Server-only, and only for Auth admin
// operations (create/ban/delete users) and for putting a customer's payment slip
// into the private payment-slips bucket (011 N1), which the public upload action
// does only after payment_slip_target said the order may take one. Every other
// caller must check the caller's role first (requireRole) and must not use this
// for ordinary table reads/writes.
export function createAdminClient() {
  const env = getAdminEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
