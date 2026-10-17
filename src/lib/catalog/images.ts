// Product image rules shared by the browser uploader and the tests. Pure, no I/O.
// The bucket (migration storage_product_images) enforces the same limits again.

export const PRODUCT_IMAGE_BUCKET = "product-images";
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export const IMAGE_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** A message for the owner, or null when the file may be uploaded. */
export function validateImageFile(file: { type: string; size: number }): string | null {
  if (!(file.type in IMAGE_EXTENSIONS)) return "Use a JPEG, PNG or WebP image.";
  if (file.size === 0) return "That file is empty.";
  if (file.size > MAX_IMAGE_BYTES) return "The image must be 2 MB or smaller.";
  return null;
}

/** `<productId>/<uuid>.<ext>`: a new name every upload, so browsers never show a stale image. */
export function productImagePath(productId: string, mimeType: string, uniqueId: string): string {
  const extension = IMAGE_EXTENSIONS[mimeType];
  if (!extension) throw new Error(`Unsupported image type: ${mimeType}`);
  return `${productId}/${uniqueId}.${extension}`;
}

/** Public URL of a stored image (the bucket is public on purpose, for the website). */
export function productImageUrl(supabaseUrl: string, path: string): string {
  return `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/${PRODUCT_IMAGE_BUCKET}/${path}`;
}
