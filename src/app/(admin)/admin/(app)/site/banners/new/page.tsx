import { requireSection } from "@/lib/auth/staff";
import { createBanner } from "../../actions";
import { BannerForm } from "../../banner-form";

export default async function NewBannerPage() {
  await requireSection("site");

  // The id is chosen here, before the row exists, so the image can be uploaded
  // into this banner's own folder (banners/<id>/...) before the save.
  const id = crypto.randomUUID();

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-10">
      <h1 className="mb-6 text-2xl font-semibold">Add banner</h1>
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
    </main>
  );
}
