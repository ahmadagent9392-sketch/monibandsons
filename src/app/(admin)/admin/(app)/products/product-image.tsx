"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  IMAGE_EXTENSIONS,
  PRODUCT_IMAGE_BUCKET,
  productImagePath,
  validateImageFile,
} from "@/lib/catalog/images";
import { createClient } from "@/lib/supabase/client";
import { setProductImage } from "./actions";

type Props = {
  productId: string;
  imagePath: string | null;
  /** Public URL of the current image, built on the server. */
  imageUrl: string | null;
};

// The browser uploads straight to storage under the owner's own session (storage
// RLS applies), then asks the server action to record the path. The file never
// goes through a Server Action (1 MB default body cap, images may be 2 MB).
export function ProductImage({ productId, imagePath, imageUrl }: Props) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const bucket = () => createClient().storage.from(PRODUCT_IMAGE_BUCKET);

  function upload() {
    if (!file) return;
    const problem = validateImageFile(file);
    if (problem) return setError(problem);
    setError(null);

    startTransition(async () => {
      const path = productImagePath(productId, file.type, crypto.randomUUID());
      const { error: uploadError } = await bucket().upload(path, file, {
        contentType: file.type,
      });
      if (uploadError) return setError("Could not upload the image. Please try again.");

      const result = await setProductImage({ id: productId, path });
      if (result.error) {
        await bucket().remove([path]); // do not leave an unused file behind
        return setError(result.error);
      }

      if (imagePath) await bucket().remove([imagePath]); // best effort: the old file
      setFile(null);
      router.refresh();
    });
  }

  function remove() {
    if (!imagePath) return;
    setError(null);

    startTransition(async () => {
      const result = await setProductImage({ id: productId, path: null });
      if (result.error) return setError(result.error);

      await bucket().remove([imagePath]);
      router.refresh();
    });
  }

  return (
    <section className="mt-10 max-w-md space-y-3 border-t pt-6">
      <Label htmlFor="image">Image</Label>

      {imageUrl ? (
        // Plain <img>: a small admin thumbnail from a public bucket. The public
        // catalogue (feature 006) will use next/image with proper remotePatterns.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt="" className="h-40 w-40 rounded-md border object-cover" />
      ) : (
        <p className="text-sm text-muted-foreground">No image yet.</p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <input
          id="image"
          type="file"
          accept={Object.keys(IMAGE_EXTENSIONS).join(",")}
          disabled={pending}
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setError(null);
          }}
          className="text-sm"
        />
        <Button type="button" size="sm" onClick={upload} disabled={!file || pending}>
          {pending ? "Working…" : imagePath ? "Replace image" : "Upload image"}
        </Button>
        {imagePath && (
          <Button type="button" variant="outline" size="sm" onClick={remove} disabled={pending}>
            Remove image
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">JPEG, PNG or WebP, up to 2 MB.</p>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
