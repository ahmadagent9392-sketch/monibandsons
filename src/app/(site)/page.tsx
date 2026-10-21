import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BannerRow } from "@/components/site/banner-row";
import { ProductCard } from "@/components/site/product-card";
import { buttonVariants } from "@/components/ui/button";
import { DIVISIONS, HOME, SITE } from "@/content/site";
import { getSiteUrl } from "@/lib/catalog/public";
import { getFeaturedProducts, getHomeBanners } from "@/lib/site/public-data";

export const metadata: Metadata = {
  title: { absolute: SITE.name },
  description: SITE.description,
  alternates: { canonical: `${getSiteUrl()}/` },
};

// A failed read leaves the section out (008): the rest of the home page still
// works, and nothing pretends there are no banners or products.
async function Banners() {
  let banners;
  try {
    banners = await getHomeBanners();
  } catch {
    return null;
  }
  return <BannerRow banners={banners} />;
}

async function FeaturedProducts() {
  let products;
  try {
    products = await getFeaturedProducts();
  } catch {
    return null;
  }
  if (products.length === 0) return null;

  return (
    <section aria-labelledby="featured-heading" className="mt-12">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="featured-heading" className="text-2xl font-semibold">
          Featured products
        </h2>
        <Link href="/products" className="text-sm font-medium hover:underline">
          See all products
        </Link>
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {products.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </ul>
    </section>
  );
}

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10">
      <Suspense fallback={null}>
        <Banners />
      </Suspense>

      <section>
        <h1 className="text-3xl font-semibold">{HOME.heading}</h1>
        <p className="mt-2 text-lg text-muted-foreground">{SITE.tagline}</p>
        {HOME.intro.map((paragraph) => (
          <p key={paragraph} className="mt-4 max-w-3xl">
            {paragraph}
          </p>
        ))}
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/products" className={buttonVariants()}>
            Browse products
          </Link>
          <Link href="/contact" className={buttonVariants({ variant: "outline" })}>
            Contact us
          </Link>
        </div>
      </section>

      <Suspense fallback={null}>
        <FeaturedProducts />
      </Suspense>

      <section id="divisions" className="mt-12 scroll-mt-6">
        <h2 className="text-2xl font-semibold">Our divisions</h2>
        <ul className="mt-4 grid gap-4 md:grid-cols-3">
          {DIVISIONS.map((division) => (
            <li key={division.slug} className="rounded-lg border p-5">
              <h3 className="font-semibold">{division.name}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{division.summary}</p>
              <Link
                href={`/divisions/${division.slug}`}
                className="mt-4 inline-block text-sm font-medium hover:underline"
              >
                Learn more<span className="sr-only"> about {division.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
