import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import type { PublicBanner } from "@/lib/site/content";

// Home page banners (008 P4): a row the visitor swipes or scrolls, with CSS
// scroll-snap only. No auto-rotation and no carousel script. With more than one
// banner the next one peeks in, so it is clear there is more to see.
export function BannerRow({ banners }: { banners: PublicBanner[] }) {
  if (banners.length === 0) return null;
  const several = banners.length > 1;

  return (
    <section aria-label="Promotions" className="mb-10">
      <ul
        className={`flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain ${several ? "pb-2" : ""}`}
      >
        {banners.map((banner, index) => (
          <li
            key={banner.id}
            className={`shrink-0 snap-start ${several ? "w-[88%] md:w-[85%]" : "w-full"}`}
          >
            <BannerLink banner={banner}>
              <div className="relative aspect-[16/9] overflow-hidden rounded-lg bg-muted sm:aspect-[8/3]">
                <Image
                  src={banner.imageUrl}
                  alt={banner.title}
                  fill
                  sizes="(min-width: 1152px) 1120px, 90vw"
                  // The first banner is usually the largest thing on screen.
                  loading={index === 0 ? "eager" : "lazy"}
                  className="object-cover"
                />
              </div>
              <div className="pt-3">
                <p className="text-lg font-semibold">{banner.title}</p>
                {banner.subtitle && <p className="text-sm text-muted-foreground">{banner.subtitle}</p>}
              </div>
            </BannerLink>
          </li>
        ))}
      </ul>
    </section>
  );
}

function BannerLink({ banner, children }: { banner: PublicBanner; children: ReactNode }) {
  if (!banner.linkUrl) return <div>{children}</div>;
  const className = "group block hover:underline focus-visible:underline";
  if (banner.external) {
    // Outside links open in a new tab (008 P2); noopener keeps the new page from
    // reaching back into this one.
    return (
      <a href={banner.linkUrl} target="_blank" rel="noopener noreferrer" className={className}>
        {children}
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
    );
  }
  return (
    <Link href={banner.linkUrl} className={className}>
      {children}
    </Link>
  );
}
