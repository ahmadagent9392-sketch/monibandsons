"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/staff";
import { inquiryHandledSchema } from "@/lib/site/inquiries-admin";
import { createClient } from "@/lib/supabase/server";

const LIST_PATH = "/admin/inquiries";

// Owner only (007 D1). The role is re-checked here, and set_inquiry_handled checks
// it again in the database; the session client keeps RLS in play.
export async function setInquiryHandled(formData: FormData): Promise<void> {
  await requireRole("owner");

  const parsed = inquiryHandledSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) throw new Error("Invalid request.");

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_inquiry_handled", {
    p_id: parsed.data.id,
    p_handled: parsed.data.handled,
  });
  if (error) throw new Error("Could not update the inquiry.");

  revalidatePath(LIST_PATH);
}
