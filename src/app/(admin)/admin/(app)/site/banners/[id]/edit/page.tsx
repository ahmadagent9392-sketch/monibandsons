import { notFound } from "next/navigation";
import { z } from "zod";
import { requireSection } from "@/lib/auth/staff";
import { getPublicEnv } from "@/lib/env";
import { siteImageUrl } from "@/lib/site/content";
import { createClient } from "@/lib/supabase/server";
import { updateBanner } from "../../../actions";
import { BannerForm } from "../../../banner-form";

export default async function EditBannerPage({
  params,
}: PageProps<"/admin/site/banners/[id]/edit">) {
  await requireSection("site");

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const supabase = await createClient();
  const { data: banner } = await supabase
    .from("site_banners")
    .select("id, title, subtitle, link_url, image_path, sort_order, is_active")
    .eq("id", id)
    .maybeSingle();
  if (!banner) notFound();

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-10">
      <h1 className="mb-6 text-2xl font-semibold">Edit banner</h1>
      <BannerForm
        action={updateBanner}
        submitLabel="Save changes"
        imageUrl={siteImageUrl(getPublicEnv().NEXT_PUBLIC_SUPABASE_URL, banner.image_path)}
        banner={{
          id: banner.id,
          title: banner.title,
          subtitle: banner.subtitle ?? "",
          linkUrl: banner.link_url ?? "",
          imagePath: banner.image_path,
          sortOrder: String(banner.sort_order),
          isActive: banner.is_active,
        }}
      />
    </main>
  );
}
