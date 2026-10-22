"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { IMAGE_EXTENSIONS, validateImageFile } from "@/lib/catalog/images";
import {
  BANNER_LIMITS,
  bannerImagePath,
  readBannerValues,
  SITE_IMAGE_BUCKET,
  type BannerFormState,
  type BannerValues,
} from "@/lib/site/content";
import { createClient } from "@/lib/supabase/client";

type Props = {
  action: (prev: BannerFormState, formData: FormData) => Promise<BannerFormState>;
  submitLabel: string;
  banner: BannerValues;
  /** Public URL of the saved image, built on the server; null for a new banner. */
  imageUrl: string | null;
};

// The browser uploads a newly chosen image straight to storage under the
// owner's own session (storage RLS applies), then calls the server action with
// the new path. The file input has no name, so the file itself is never sent to
// the Server Action (1 MB body cap; images may be 2 MB).
export function BannerForm({ action, submitLabel, banner, imageUrl }: Props) {
  const [file, setFile] = useState<File | null>(null);

  async function submit(prev: BannerFormState, formData: FormData): Promise<BannerFormState> {
    // React clears the file input after every action, so the chosen file is
    // used once; after a failure the owner picks it again.
    const chosen = file;
    setFile(null);
    if (!chosen) return action(prev, formData);

    const previousPath = readBannerValues(formData).imagePath;
    const problem = validateImageFile(chosen);
    if (problem) {
      return { fieldErrors: { imagePath: [problem] }, values: readBannerValues(formData) };
    }

    const bucket = createClient().storage.from(SITE_IMAGE_BUCKET);
    const path = bannerImagePath(banner.id, chosen.type, crypto.randomUUID());
    const { error } = await bucket.upload(path, chosen, { contentType: chosen.type });
    if (error) {
      return {
        error: "Could not upload the image. Please try again.",
        values: readBannerValues(formData),
      };
    }

    formData.set("imagePath", path);
    // A successful save redirects (throws), so this only continues on a failure.
    const result = await action(prev, formData);
    await bucket.remove([path]); // do not leave an unused file behind
    return {
      ...result,
      values: { ...(result?.values ?? readBannerValues(formData)), imagePath: previousPath },
    };
  }

  const [state, formAction, pending] = useActionState(submit, undefined);
  const fieldError = (name: string) => state?.fieldErrors?.[name]?.[0];
  // React clears an uncontrolled form after every action; handing the typed
  // values back as defaults keeps them when something needs fixing.
  const values = state?.values ?? banner;

  return (
    <form action={formAction} className="max-w-xl space-y-4" noValidate>
      <input type="hidden" name="id" value={banner.id} />
      <input type="hidden" name="imagePath" value={values.imagePath} />

      <div className="space-y-2">
        <Label htmlFor="title">Title</Label>
        <Input
          id="title"
          name="title"
          defaultValue={values.title}
          required
          maxLength={BANNER_LIMITS.title}
          aria-invalid={fieldError("title") ? true : undefined}
        />
        <p className="text-xs text-muted-foreground">Shown on the banner and read out by screen readers.</p>
        {fieldError("title") && <p className="text-sm text-destructive">{fieldError("title")}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="subtitle">Subtitle (optional)</Label>
        <Input
          id="subtitle"
          name="subtitle"
          defaultValue={values.subtitle}
          maxLength={BANNER_LIMITS.subtitle}
          aria-invalid={fieldError("subtitle") ? true : undefined}
        />
        {fieldError("subtitle") && (
          <p className="text-sm text-destructive">{fieldError("subtitle")}</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="linkUrl">Link (optional)</Label>
        <Input
          id="linkUrl"
          name="linkUrl"
          defaultValue={values.linkUrl}
          maxLength={BANNER_LIMITS.link}
          placeholder="/products or https://…"
          aria-invalid={fieldError("linkUrl") ? true : undefined}
        />
        <p className="text-xs text-muted-foreground">
          A page on this site (starting with /) or a full https:// address. Outside links open in a
          new tab.
        </p>
        {fieldError("linkUrl") && <p className="text-sm text-destructive">{fieldError("linkUrl")}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="image">Image</Label>
        {imageUrl ? (
          // Plain <img>: a small admin preview from the public bucket.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageUrl}
            alt=""
            className="aspect-[8/3] w-full max-w-md rounded-md border object-cover"
          />
        ) : (
          <p className="text-sm text-muted-foreground">No image yet.</p>
        )}
        <input
          id="image"
          type="file"
          accept={Object.keys(IMAGE_EXTENSIONS).join(",")}
          disabled={pending}
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="block text-sm"
          aria-invalid={fieldError("imagePath") ? true : undefined}
        />
        <p className="text-xs text-muted-foreground">
          JPEG, PNG or WebP, up to 2 MB. A wide picture works best (about 1600 × 600 px).
          {banner.imagePath && " Choose a file only to replace the current image."}
        </p>
        {fieldError("imagePath") && (
          <p className="text-sm text-destructive">{fieldError("imagePath")}</p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="sortOrder">Order</Label>
          <Input
            id="sortOrder"
            name="sortOrder"
            defaultValue={values.sortOrder}
            inputMode="numeric"
            placeholder="0"
            aria-invalid={fieldError("sortOrder") ? true : undefined}
          />
          <p className="text-xs text-muted-foreground">Lower numbers show first (-1000 to 1000).</p>
          {fieldError("sortOrder") && (
            <p className="text-sm text-destructive">{fieldError("sortOrder")}</p>
          )}
        </div>
        <label className="flex items-center gap-2 self-center text-sm">
          <input type="checkbox" name="isActive" defaultChecked={values.isActive} />
          Show on the home page
        </label>
      </div>

      {state?.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}

      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
        <Link href="/admin/site" className={buttonVariants({ variant: "outline" })}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
