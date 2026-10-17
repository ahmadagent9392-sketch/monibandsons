"use cache";

import "server-only";
import { cacheLife } from "next/cache";
import { createPublicClient } from "@/lib/supabase/public";
import { mapBranchRows, type SiteBranch } from "@/lib/site/public";

// Cached read of the public shop list (007 P5). A branch change can take up to
// about 5 minutes to show. Errors throw; the contact page shows a message and
// keeps the form, so a failed read is never shown as "no shops".
export async function getSiteBranches(): Promise<SiteBranch[]> {
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
  const { data, error } = await createPublicClient().rpc("site_branches");
  if (error) throw new Error(`site_branches failed: ${error.message}`);
  return mapBranchRows(data);
}
