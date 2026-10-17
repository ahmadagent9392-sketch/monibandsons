import { pgEnum } from "drizzle-orm/pg-core";

export const staffRole = pgEnum("staff_role", [
  "owner",
  "branch_manager",
  "cashier",
  "online_staff",
]);

export const branchKind = pgEnum("branch_kind", ["shop", "godown"]);
