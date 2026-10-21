import { z } from "zod";

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
});

const adminSchema = publicSchema.extend({
  SUPABASE_SECRET_KEY: z.string().min(1),
});

const serverSchema = adminSchema.extend({
  DATABASE_URL: z.string().min(1),
});

// New-order email (012 D1): SMTP settings plus the alert address. All five are
// optional at start-up; without them no email is sent (012 P4).
const mailSchema = z.object({
  SMTP_HOST: z.string().trim().min(1),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535),
  SMTP_USER: z.string().trim().min(1),
  SMTP_PASS: z.string().min(1),
  ORDER_ALERT_EMAIL: z.email(),
});

export type PublicEnv = z.infer<typeof publicSchema>;
export type AdminEnv = z.infer<typeof adminSchema>;
export type ServerEnv = z.infer<typeof serverSchema>;
export type MailEnv = z.infer<typeof mailSchema>;

// NEXT_PUBLIC_* must be referenced literally so Next.js can inline them.
export function getPublicEnv(): PublicEnv {
  return publicSchema.parse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
}

// Server-only: Supabase URL + secret key, without the direct DB connection string.
export function getAdminEnv(): AdminEnv {
  return adminSchema.parse({
    ...getPublicEnv(),
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
  });
}

// Server-only: call from server code only (never from client components).
export function getServerEnv(): ServerEnv {
  return serverSchema.parse({
    ...getPublicEnv(),
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
    DATABASE_URL: process.env.DATABASE_URL,
  });
}

// Server-only: the secret that keys the rate-limit hashes (014 P1), or null when it
// is missing or too short. Without it the limiter lets requests through (014 P3).
export function getRateLimitSecret(): string | null {
  const parsed = z.string().min(16).safeParse(process.env.RATE_LIMIT_SECRET);
  return parsed.success ? parsed.data : null;
}

// Server-only: the mail settings, or null when any is missing or malformed, so a
// missing setting never breaks an order or a page.
export function getMailEnv(): MailEnv | null {
  const parsed = mailSchema.safeParse({
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    ORDER_ALERT_EMAIL: process.env.ORDER_ALERT_EMAIL,
  });
  return parsed.success ? parsed.data : null;
}
