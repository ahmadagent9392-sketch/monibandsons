"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { checkSlipFile, readSlipValues, slipStoragePath, slipUploadRefusal, slipUploadSchema, type SlipUploadState } from "@/lib/orders/slip";
import { isHoneypotFilled } from "@/lib/site/inquiry";
import { isIpRateLimited, isRateLimited, numberKey, RATE_LIMIT_MESSAGE, RATE_RULES } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

const BUCKET = "payment-slips";
const GENERIC = "We could not save your slip. Please try again.";

// Public action: no login, so there is no role to check (011). The order is found
// by number + phone through payment_slip_target; the file is put in the private
// bucket with the secret key only after that said yes (011 N1); then
// submit_payment_proof re-checks everything and records it. If anything after the
// upload fails, the file is removed again. Database text is never shown. Never cached.
// Both functions are server-only (014 D1), so they are called with the secret key,
// after the limits: per visitor address and per typed order number.
export async function uploadPaymentSlip(_prev: SlipUploadState, formData: FormData): Promise<SlipUploadState> {
  const values = readSlipValues(formData);

  // A filled trap field means a bot: look successful and save nothing.
  if (isHoneypotFilled(formData)) return { done: true };

  const parsed = slipUploadSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };

  const file = formData.get("file");
  if (!(file instanceof File)) return { fieldErrors: { file: ["Please choose a file to upload."] }, values };

  if (
    (await isIpRateLimited(RATE_RULES.slipIp)) ||
    (await isRateLimited(RATE_RULES.slipNumber, numberKey(parsed.data.number)))
  ) {
    return { error: RATE_LIMIT_MESSAGE, values };
  }

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return { error: GENERIC, values };
  }
  const checked = checkSlipFile(bytes.length, bytes.subarray(0, 16));
  if (!checked.ok) return { fieldErrors: { file: [checked.error] }, values };

  const client = createAdminClient();
  let orderId: string;
  try {
    const target = await client.rpc("payment_slip_target", { p_number: parsed.data.number, p_phone: parsed.data.phone });
    if (target.error) return { ...slipUploadRefusal(target.error), values };
    if (typeof target.data !== "string") return { error: GENERIC, values };
    orderId = target.data;
  } catch {
    return { error: GENERIC, values };
  }

  const path = slipStoragePath(orderId, randomUUID(), checked.ext);
  const storage = createAdminClient().storage.from(BUCKET);
  const removeFile = async () => {
    try {
      await storage.remove([path]);
    } catch {
      // Nothing more to do; a stray file is private and harmless.
    }
  };

  try {
    const upload = await storage.upload(path, bytes, { contentType: checked.contentType, upsert: false });
    if (upload.error) return { error: GENERIC, values };
  } catch {
    await removeFile();
    return { error: GENERIC, values };
  }

  try {
    const recorded = await client.rpc("submit_payment_proof", {
      p_number: parsed.data.number,
      p_phone: parsed.data.phone,
      p_path: path,
      p_content_type: checked.contentType,
      p_size: checked.size,
    });
    if (recorded.error) {
      await removeFile();
      return { ...slipUploadRefusal(recorded.error), values };
    }
  } catch {
    await removeFile();
    return { error: GENERIC, values };
  }

  return { done: true };
}
