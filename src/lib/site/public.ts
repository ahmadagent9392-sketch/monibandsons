import { z } from "zod";

// Pure mapping for the public shop list (007 D3). Rows come from the
// `site_branches` function: name, address and phone of active shops only.

export type SiteBranch = { name: string; address: string | null; phone: string | null };

const branchRowSchema = z.object({
  name: z.string(),
  address: z.string().nullable(),
  phone: z.string().nullable(),
});

/** Check the function result; a wrong shape throws instead of showing a broken list. */
export function mapBranchRows(rows: unknown): SiteBranch[] {
  return z
    .array(branchRowSchema)
    .parse(rows ?? [])
    .map((row) => ({
      name: row.name,
      address: row.address?.trim() || null,
      phone: row.phone?.trim() || null,
    }));
}
