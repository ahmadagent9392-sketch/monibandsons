import { z } from "zod";

export const STAFF_ROLES = ["owner", "branch_manager", "cashier", "online_staff"] as const;
export type StaffRoleValue = (typeof STAFF_ROLES)[number];

export const ROLE_LABELS: Record<StaffRoleValue, string> = {
  owner: "Owner",
  branch_manager: "Branch manager",
  cashier: "Cashier",
  online_staff: "Online staff",
};

// Rule D2 (docs/specs/001-auth-roles-branches/spec.md). Also enforced inside
// the save_staff RPC, so a direct API call cannot break it either.
export const BRANCH_RULE_HINT: Record<StaffRoleValue, string> = {
  owner: "Owners see every branch. Do not assign any.",
  branch_manager: "Choose at least one branch.",
  cashier: "Choose exactly one branch.",
  online_staff: "Branches are optional.",
};

const roleSchema = z.enum(STAFF_ROLES, { error: "Choose a role" });
const fullNameSchema = z.string().trim().min(1, "Name is required").max(100);
const branchIdsSchema = z.array(z.uuid()).transform((ids) => [...new Set(ids)]);

function checkBranchCount(
  value: { role: StaffRoleValue; branchIds: string[] },
  ctx: z.RefinementCtx,
) {
  const count = value.branchIds.length;
  const fail = (message: string) =>
    ctx.addIssue({ code: "custom", path: ["branchIds"], message });

  if (value.role === "cashier" && count !== 1) fail(BRANCH_RULE_HINT.cashier);
  if (value.role === "branch_manager" && count < 1) fail(BRANCH_RULE_HINT.branch_manager);
  if (value.role === "owner" && count !== 0) fail(BRANCH_RULE_HINT.owner);
}

export const createStaffSchema = z
  .object({
    email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
    fullName: fullNameSchema,
    // D1: the owner sets the initial password. 72 is bcrypt's byte limit.
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(72, "Password must be at most 72 characters"),
    role: roleSchema,
    branchIds: branchIdsSchema,
  })
  .superRefine(checkBranchCount);

export const updateStaffSchema = z
  .object({
    userId: z.uuid(),
    fullName: fullNameSchema,
    role: roleSchema,
    branchIds: branchIdsSchema,
  })
  .superRefine(checkBranchCount);

export const setStaffActiveSchema = z.object({
  userId: z.uuid(),
  active: z.enum(["true", "false"]).transform((v) => v === "true"),
});

/** FormData -> plain object; repeated `branchIds` checkboxes become an array. */
export function staffFormToObject(formData: FormData) {
  return { ...Object.fromEntries(formData), branchIds: formData.getAll("branchIds") };
}

export type StaffFormState =
  | { error?: string; fieldErrors?: Record<string, string[] | undefined> }
  | undefined;
