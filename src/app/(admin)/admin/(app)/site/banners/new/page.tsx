import { requireSection } from "@/lib/auth/staff";
import { createBanner } from "../../actions";
import { BannerForm } from "../../banner-form";
import { PageHeader } from "@/components/admin/page-header";

export default async function NewBannerPage() {
  await requireSection("site");

  // The id is chosen here, before the row exists, so the image can be uploaded
  // into this banner's own folder (banners/<id>/...) before the save.
  const id = crypto.randomUUID();

  return (
    <main className="mx-auto w-full max-w-4xl p-4 lg:p-8">
      <PageHeader
        title="Add banner"
      />
      <div className="rounded-2xl border bg-card p-5 shadow-xs sm:p-6">
      <BannerForm
        action={createBanner}
        submitLabel="Create banner"
        imageUrl={null}
        banner={{
          id,
          title: "",
          subtitle: "",
          linkUrl: "",
          imagePath: "",
          sortOrder: "0",
          isActive: true,
        }}
      />
      </div>
    </main>
  );
}
