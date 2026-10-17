import {
  bigint,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

// Insert-only. Rows are written by SECURITY DEFINER triggers (hand-written SQL),
// never directly by the app (domain invariant 4).
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    occurredAt: timestamp("occurred_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // auth.uid() of the caller; null when the change had no logged-in user.
    actorId: uuid("actor_id"),
    entity: text("entity").notNull(),
    entityId: uuid("entity_id"),
    action: text("action").notNull(),
    oldValues: jsonb("old_values"),
    newValues: jsonb("new_values"),
  },
  (t) => [index("audit_log_entity_idx").on(t.entity, t.entityId)],
).enableRLS();
