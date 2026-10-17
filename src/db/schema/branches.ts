import { sql } from "drizzle-orm";
import { boolean, check, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { branchKind } from "./enums";

export const branches = pgTable(
  "branches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull().unique(),
    // Short unique code used in invoice numbers, e.g. SHOP-2026-000123 (004 D2).
    code: text("code").notNull().unique(),
    kind: branchKind("kind").notNull(),
    address: text("address"),
    phone: text("phone"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [check("branches_code_format", sql`${t.code} ~ '^[A-Z0-9]{2,8}$'`)],
).enableRLS();
