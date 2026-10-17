"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth/staff";
import {
  bannerActiveSchema,
  bannerIdSchema,
  bannerSchema,
  readBannerValues,
  SITE_CONTENT_TAG,
  SITE_IMAGE_BUCKET,
  type BannerFormState,
  type BannerInput,
} from "@/lib/site/content";
import { createClient } from "@/lib/supabase/server";

const SITE_PATH = "/admin/site";
const UNIQUE_VIOLATION = "23505";

// Owner only (008 D1). Every action re-checks the role itself; writes go through
// the owner's session client, so RLS on the tables and the bucket applies too.
// The browser uploads the image before calling create / update (the file never
// goes through a Server Action, whose body is capped at 1 MB); these actions
// only record the path and remove files that are no longer used.

function toRow(input: BannerInput) {
  return {
    title: input.title,
    subtitle: input.subtitle,
    link_url: input.linkUrl,
    image_path: input.imagePath,
    sort_order: input.sortOrder,
    is_active: input.isActive,
  };
}

/** Expire the home page content and refresh the admin list (008 P7). */
function refresh() {
  updateTag(SITE_CONTENT_TAG);
  revalidatePath(SITE_PATH);
}

/** Best effort: a file left behind is harmless, a failed save is not. */
async function removeImage(
  supabase: Awaited<ReturnType<typeof createClient>>,
  path: string | null | undefined,
) {
  if (path) await supabase.storage.from(SITE_IMAGE_BUCKET).remove([path]);
}

export async function createBanner(
  _prev: BannerFormState,
  formData: FormData,
): Promise<BannerFormState> {
  await requireRole("owner");

  const values = readBannerValues(formData);
  const parsed = bannerSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };

  const supabase = await createClient();
  const { error } = await supabase
    .from("site_banners")
    .insert({ id: parsed.data.id, ...toRow(parsed.data) });
  if (error) {
    return {
      error:
        error.code === UNIQUE_VIOLATION
          ? "This banner was already saved. Go back to the list to see it."
          : "Could not save the banner. Please try again.",
      values,
    };
  }

  refresh();
  redirect(SITE_PATH);
}

export async function updateBanner(
  _prev: BannerFormState,
  formData: FormData,
): Promise<BannerFormState> {
  await requireRole("owner");

  const values = readBannerValues(formData);
  const parsed = bannerSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };

  const supabase = await createClient();
  const { data: current, error: readError } = await supabase
    .from("site_banners")
    .select("image_path")
    .eq("id", parsed.data.id)
    .maybeSingle();
  if (readError) return { error: "Could not save the banner. Please try again.", values };
  if (!current) return { error: "Banner not found.", values };

  const { data, error } = await supabase
    .from("site_banners")
    .update(toRow(parsed.data))
    .eq("id", parsed.data.id)
    .select("id");
  if (error) return { error: "Could not save the banner. Please try again.", values };
  if (!data || data.length === 0) return { error: "Banner not found.", values };

  if (current.image_path !== parsed.data.imagePath) {
    await removeImage(supabase, current.image_path);
  }

  refresh();
  redirect(SITE_PATH);
}

export async function setBannerActive(formData: FormData): Promise<void> {
  await requireRole("owner");

  const parsed = bannerActiveSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) throw new Error("Invalid request.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("site_banners")
    .update({ is_active: parsed.data.active })
    .eq("id", parsed.data.id)
    .select("id");
  if (error || !data || data.length === 0) throw new Error("Could not update the banner.");

  refresh();
}

// Banners are not business records, so they may be deleted (008 P6). The row
// goes first; its image file is removed after.
export async function deleteBanner(formData: FormData): Promise<void> {
  await requireRole("owner");

  const parsed = bannerIdSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) throw new Error("Invalid request.");

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("site_banners")
    .delete()
    .eq("id", parsed.data.id)
    .select("image_path");
  if (error || !data || data.length === 0) throw new Error("Could not delete the banner.");

  await removeImage(supabase, data[0].image_path);
  refresh();
}
