"use server";

import { z } from "zod";
import {
  inquirySchema,
  isHoneypotFilled,
  readInquiryValues,
  type InquiryFormState,
} from "@/lib/site/inquiry";
import { isIpRateLimited, RATE_LIMIT_MESSAGE, RATE_RULES } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

const CHECK_VIOLATION = "23514";

// Public action: no login, so there is no role to check. submit_inquiry is
// server-only (014 D1), so it is called with the secret key after the per-visitor
// limit; the function re-validates everything in the database. Never cached.
export async function submitInquiry(
  _prev: InquiryFormState,
  formData: FormData,
): Promise<InquiryFormState> {
  // A filled trap field means a bot. Look successful and save nothing (007 P3).
  if (isHoneypotFilled(formData)) return { success: true };

  const values = readInquiryValues(formData);
  const parsed = inquirySchema.safeParse(values);
  if (!parsed.success) {
    return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  }

  if (await isIpRateLimited(RATE_RULES.inquiryIp)) return { error: RATE_LIMIT_MESSAGE, values };

  const { error } = await createAdminClient().rpc("submit_inquiry", {
    p_name: parsed.data.name,
    p_phone: parsed.data.phone,
    p_email: parsed.data.email,
    p_topic: parsed.data.topic,
    p_message: parsed.data.message,
  });

  if (error) {
    // Never show database text to a visitor.
    return {
      error:
        error.code === CHECK_VIOLATION
          ? "Please check your details and try again."
          : "We could not send your message. Please try again, or contact us on WhatsApp.",
      values,
    };
  }

  return { success: true };
}
