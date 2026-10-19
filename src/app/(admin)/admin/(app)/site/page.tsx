import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import { getPublicEnv } from "@/lib/env";
import {
  mapFeaturedAdminRows,
  MAX_PUBLIC_BANNERS,
  MAX_PUBLIC_FEATURED,
  shownFeaturedIds,
  siteImageUrl,
} from "@/lib/site/content";
import { createClient } from "@/lib/supabase/server";
import {
  addFeaturedProduct,
  deleteBanner,
  removeFeaturedProduct,
  setBannerActive,
  setFeaturedOrder,
} from "./actions";
import { AddFeaturedForm, FeaturedOrderForm } from "./featured-forms";

export default async function SiteContentPage() {
  await requireSection("site");

  // Session client: RLS decides what is returned (owner only).
  const supabase = await createClient();
  const [{ data: banners, error }, featuredResult, { data: activeProducts }] = await Promise.all([
    supabase
      .from("site_banners")
      .select("id, title, subtitle, link_url, image_path, sort_order, is_active")
      .order("sort_order")
      .order("created_at")
      .order("id"),
    supabase
      .from("featured_products")
      .select("product_id, sort_order, products(name, is_active, categories(is_active))"),
    supabase.from("products").select("id, name").eq("is_active", true).order("name"),
  ]);

  const supabaseUrl = getPublicEnv().NEXT_PUBLIC_SUPABASE_URL;
  const activeCount = (banners ?? []).filter((b) => b.is_active).length;

  const featured = featuredResult.error ? null : mapFeaturedAdminRows(featuredResult.data);
  const featuredIds = new Set((featured ?? []).map((f) => f.productId));
  const addable = (activeProducts ?? []).filter((p) => !featuredIds.has(p.id));
  const visibleCount = featured ? featured.filter((f) => f.visible).length : 0;
  const shown = shownFeaturedIds(featured ?? []);

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-10">
      <h1 className="mb-1 text-2xl font-semibold">Website</h1>
      <p className="mb-8 text-sm text-zinc-600 dark:text-zinc-400">
        What the home page shows. Changes appear on the website straight away.
      </p>

      <section aria-labelledby="banners-heading">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 id="banners-heading" className="text-xl font-semibold">
            Banners
          </h2>
          <Link href="/admin/site/banners/new" className={buttonVariants()}>
            Add banner
          </Link>
        </div>
        <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-400">
          The home page shows the first {MAX_PUBLIC_BANNERS} banners that are on, lowest order
          first.
          {activeCount > MAX_PUBLIC_BANNERS &&
            ` ${activeCount} are on now, so ${activeCount - MAX_PUBLIC_BANNERS} will not show.`}
        </p>

        {error && (
          <p role="alert" className="text-sm text-red-600">
            Could not load banners.
          </p>
        )}

        {banners && banners.length === 0 && (
          <p className="text-zinc-600 dark:text-zinc-400">No banners yet.</p>
        )}

        {banners && banners.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b text-zinc-500">
                <tr>
                  <th className="py-2 pr-4 font-medium">
                    <span className="sr-only">Image</span>
                  </th>
                  <th className="py-2 pr-4 font-medium">Title</th>
                  <th className="py-2 pr-4 font-medium">Link</th>
                  <th className="py-2 pr-4 text-right font-medium">Order</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {banners.map((b) => (
                  <tr key={b.id} className="border-b align-top">
                    <td className="py-2 pr-4">
                      {/* Plain <img>: small admin thumbnail from the public bucket. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={siteImageUrl(supabaseUrl, b.image_path)}
                        alt=""
                        className="h-12 w-32 rounded border object-cover"
                      />
                    </td>
                    <td className="py-2 pr-4">
                      <span className="font-medium">{b.title}</span>
                      {b.subtitle && (
                        <span className="block text-zinc-600 dark:text-zinc-400">{b.subtitle}</span>
                      )}
                    </td>
                    <td className="max-w-48 break-all py-2 pr-4">{b.link_url ?? "—"}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{b.sort_order}</td>
                    <td className="py-2 pr-4">{b.is_active ? "On" : "Off"}</td>
                    <td className="py-2">
                      <div className="flex flex-wrap gap-2">
                        <Link
                          href={`/admin/site/banners/${b.id}/edit`}
                          className={buttonVariants({ variant: "outline", size: "sm" })}
                        >
                          Edit
                        </Link>
                        <form action={setBannerActive}>
                          <input type="hidden" name="id" value={b.id} />
                          <input type="hidden" name="active" value={b.is_active ? "false" : "true"} />
                          <Button type="submit" variant="outline" size="sm">
                            {b.is_active ? "Switch off" : "Switch on"}
                          </Button>
                        </form>
                        <form action={deleteBanner}>
                          <input type="hidden" name="id" value={b.id} />
                          <Button type="submit" variant="outline" size="sm" aria-label={`Delete banner ${b.title}`}>
                            Delete
                          </Button>
                        </form>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="featured-heading" className="mt-12">
        <h2 id="featured-heading" className="mb-4 text-xl font-semibold">
          Featured products
        </h2>
        <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-400">
          The home page shows up to {MAX_PUBLIC_FEATURED} of these, lowest order first. A product
          that is deactivated, or in a deactivated category, stays on this list but is hidden on
          the website until it is active again.
          {visibleCount > MAX_PUBLIC_FEATURED &&
            ` ${visibleCount} can be shown now, so ${visibleCount - MAX_PUBLIC_FEATURED} will not show.`}
        </p>

        {featured && <AddFeaturedForm action={addFeaturedProduct} products={addable} />}

        {!featured && (
          <p role="alert" className="text-sm text-red-600">
            Could not load featured products.
          </p>
        )}

        {featured && featured.length === 0 && (
          <p className="mt-6 text-zinc-600 dark:text-zinc-400">No featured products yet.</p>
        )}

        {featured && featured.length > 0 && (
          <ol className="mt-6 divide-y border-y">
            {featured.map((f) => (
              <li key={f.productId} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <span className="min-w-0 flex-1 basis-48">
                  <span className="font-medium">{f.name}</span>
                  {!f.visible && (
                    <span className="ml-2 rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                      Hidden: product or category is deactivated
                    </span>
                  )}
                  {f.visible && !shown.has(f.productId) && (
                    <span className="ml-2 text-xs text-zinc-500">
                      Not shown: past the first {MAX_PUBLIC_FEATURED}
                    </span>
                  )}
                </span>
                <FeaturedOrderForm
                  action={setFeaturedOrder}
                  productId={f.productId}
                  name={f.name}
                  sortOrder={f.sortOrder}
                />
                <form action={removeFeaturedProduct}>
                  <input type="hidden" name="productId" value={f.productId} />
                  <Button type="submit" variant="outline" size="sm" aria-label={`Remove ${f.name} from featured`}>
                    Remove
                  </Button>
                </form>
              </li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}
