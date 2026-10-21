"use server";

import { z } from "zod";
import { isHoneypotFilled } from "@/lib/site/inquiry";
import { isIpRateLimited, isRateLimited, numberKey, RATE_LIMIT_MESSAGE, RATE_RULES } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  parseTrackResult,
  readTrackValues,
  TRACK_NOT_FOUND,
  trackInputSchema,
  trackRefusal,
  type TrackState,
} from "@/lib/orders/track";

// Public action: no login, so there is no role to check (013). The order is found
// by number + phone inside track_order, which gives one refusal for every miss and
// returns only the public fields. A filled trap field looks like a miss. The phone
// is never logged. Never cached. track_order is server-only (014 D1), so it is called
// with the secret key, after the limits: per visitor address and per typed order
// number (counted whether or not the order exists, so the limit reveals nothing).
export async function trackOrder(_prev: TrackState, formData: FormData): Promise<TrackState> {
  const values = readTrackValues(formData);

  // A filled trap field means a bot: answer like a miss and call nothing.
  if (isHoneypotFilled(formData)) return { error: TRACK_NOT_FOUND, values };

  const parsed = trackInputSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };

  if (
    (await isIpRateLimited(RATE_RULES.trackIp)) ||
    (await isRateLimited(RATE_RULES.trackNumber, numberKey(parsed.data.number)))
  ) {
    return { error: RATE_LIMIT_MESSAGE, values };
  }

  try {
    const { data, error } = await createAdminClient().rpc("track_order", {
      p_number: parsed.data.number,
      p_phone: parsed.data.phone,
    });
    if (error) return { ...trackRefusal(error), values };
    const result = parseTrackResult(data);
    if (!result) return { ...trackRefusal(null), values };
    return { result, values };
  } catch {
    return { ...trackRefusal(null), values };
  }
}
