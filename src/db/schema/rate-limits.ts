import { bigserial, index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// Hits counted by check_rate_limit (014). Written and read only by that function
// (hand-written SQL, service role); no policies, so no one else can touch it.
// key_hash is an HMAC of the visitor's IP or the typed order number, never the raw value.
export const rateLimitHits = pgTable(
  "rate_limit_hits",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    bucket: text("bucket").notNull(),
    keyHash: text("key_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("rate_limit_hits_lookup_idx").on(t.bucket, t.keyHash, t.createdAt)],
);
