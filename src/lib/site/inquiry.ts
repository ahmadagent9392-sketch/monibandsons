import { z } from "zod";

// Contact-form rules (007 P2). They mirror the table checks on `inquiries` and
// the trimming in `submit_inquiry`, so a clean form never reaches a database
// error. The database stays the real guard.

export const INQUIRY_TOPICS = [
  { value: "general", label: "General question" },
  { value: "products", label: "Products" },
  { value: "associates", label: "Munzir and Sons Associates" },
  { value: "solution_hub", label: "The Solution Hub" },
  { value: "social_media", label: "Social Media Services" },
] as const;

export type InquiryTopic = (typeof INQUIRY_TOPICS)[number]["value"];

// Hidden trap field (007 P3). Real visitors never see it; bots fill every field.
export const HONEYPOT_FIELD = "company_website";

export const INQUIRY_LIMITS = { name: 100, email: 200, message: 2000 } as const;

const PHONE_PATTERN = /^[0-9+ -]{7,20}$/;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export const inquirySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Please enter your name")
    .max(INQUIRY_LIMITS.name, `Use at most ${INQUIRY_LIMITS.name} characters`),
  phone: z
    .string()
    .trim()
    .regex(PHONE_PATTERN, "Enter a phone number of 7 to 20 digits (spaces, + and - are fine)"),
  email: z
    .string()
    .trim()
    .max(INQUIRY_LIMITS.email, `Use at most ${INQUIRY_LIMITS.email} characters`)
    .refine((v) => v === "" || EMAIL_PATTERN.test(v), "Enter a valid email address or leave it empty")
    .transform((v) => (v === "" ? null : v)),
  topic: z.enum(
    INQUIRY_TOPICS.map((t) => t.value) as [InquiryTopic, ...InquiryTopic[]],
    { error: "Choose a topic" },
  ),
  message: z
    .string()
    .trim()
    .min(1, "Please write a message")
    .max(INQUIRY_LIMITS.message, `Use at most ${INQUIRY_LIMITS.message} characters`),
});

export type InquiryInput = z.infer<typeof inquirySchema>;

/** The text the visitor typed, handed back so a failed submit does not clear the form. */
export type InquiryValues = Record<"name" | "phone" | "email" | "topic" | "message", string>;

export type InquiryFormState =
  | {
      success?: boolean;
      error?: string;
      fieldErrors?: Record<string, string[] | undefined>;
      values?: InquiryValues;
    }
  | undefined;

/**
 * Pull the visible fields out of a form as plain strings (missing = empty).
 * Browsers send a textarea's line breaks as CRLF; they become a single "\n" so
 * the stored text and the 2000-character limit match what the visitor typed.
 */
export function readInquiryValues(formData: FormData): InquiryValues {
  const text = (key: keyof InquiryValues) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : "";
  };
  return {
    name: text("name"),
    phone: text("phone"),
    email: text("email"),
    topic: text("topic") || "general",
    message: text("message").replace(/\r\n?/g, "\n"),
  };
}

/** True when the hidden trap field has any text in it. */
export function isHoneypotFilled(formData: FormData): boolean {
  const value = formData.get(HONEYPOT_FIELD);
  return typeof value === "string" && value.trim() !== "";
}
