"use cache";

import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { mapFeaturedRows, type CatalogProduct } from "@/lib/catalog/public";
import { getPublicEnv } from "@/lib/env";
import { mapPickupShopRows, type PickupShop } from "@/lib/orders/order";
import { createPublicClient } from "@/lib/supabase/public";
import { mapPublicBannerRows, SITE_CONTENT_TAG, type PublicBanner } from "@/lib/site/content";
import { mapBranchRows, type SiteBranch } from "@/lib/site/public";

// Cached read of the public shop list (007 P5). A branch change can take up to
// about 5 minutes to show. Errors throw; the contact page shows a message and
// keeps the form, so a failed read is never shown as "no shops".
export async function getSiteBranches(): Promise<SiteBranch[]> {
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
  const { data, error } = await createPublicClient().rpc("site_branches");
  if (error) throw new Error(`site_branches failed: ${error.message}`);
  return mapBranchRows(data);
}

// Home page content (008 P7): cached for about 5 minutes, but a save in
// /admin/site expires the tag at once. Price and stock changes on featured
// products still take up to 5 minutes, as in the catalogue. Errors throw; the
// home page then leaves the section out.
export async function getHomeBanners(): Promise<PublicBanner[]> {
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
  cacheTag(SITE_CONTENT_TAG);
  const { data, error } = await createPublicClient().rpc("site_banners_public");
  if (error) throw new Error(`site_banners_public failed: ${error.message}`);
  return mapPublicBannerRows(data, getPublicEnv().NEXT_PUBLIC_SUPABASE_URL);
}

export async function getFeaturedProducts(): Promise<CatalogProduct[]> {
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
  cacheTag(SITE_CONTENT_TAG);
  const { data, error } = await createPublicClient().rpc("catalog_featured");
  if (error) throw new Error(`catalog_featured failed: ${error.message}`);
  return mapFeaturedRows(data, getPublicEnv().NEXT_PUBLIC_SUPABASE_URL);
}

// Cached list of the shops a pickup order may name (009 D1), like the contact
// page's shop list. place_order re-checks that the shop is active.
export async function getPickupShops(): Promise<PickupShop[]> {
  cacheLife({ stale: 300, revalidate: 300, expire: 3600 });
  const { data, error } = await createPublicClient().rpc("site_pickup_shops");
  if (error) throw new Error(`site_pickup_shops failed: ${error.message}`);
  return mapPickupShopRows(data);
}
