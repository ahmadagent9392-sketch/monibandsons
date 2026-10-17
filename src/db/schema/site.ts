import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { inquiryTopic } from "./enums";

// Website contact-form messages (007). Written only by the submit_inquiry
// function (hand-written SQL), read by the owner only; staff mark them handled
// through set_inquiry_handled. Never edited or deleted by the app.
export const inquiries = pgTable(
  "inquiries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    email: text("email"),
    topic: inquiryTopic("topic").notNull().default("general"),
    message: text("message").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    handledAt: timestamp("handled_at", { withTimezone: true }),
    // auth.uid() of the owner who marked it handled.
    handledBy: uuid("handled_by"),
  },
  (t) => [
    index("inquiries_created_at_idx").on(t.createdAt.desc()),
    check("inquiries_name_length", sql`char_length(${t.name}) between 1 and 100`),
    check("inquiries_phone_format", sql`${t.phone} ~ '^[0-9+ -]{7,20}$'`),
    check(
      "inquiries_email_format",
      // POSIX classes, not \s and \., because backslashes are eaten by the template string.
      sql`${t.email} is null or (char_length(${t.email}) <= 200 and ${t.email} ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$')`,
    ),
    check("inquiries_message_length", sql`char_length(${t.message}) between 1 and 2000`),
    check(
      "inquiries_handled_pair",
      sql`(${t.handledAt} is null) = (${t.handledBy} is null)`,
    ),
  ],
).enableRLS();
