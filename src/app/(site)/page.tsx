import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { DIVISIONS, HOME, SITE } from "@/content/site";
import { getSiteUrl } from "@/lib/catalog/public";

export const metadata: Metadata = {
  title: { absolute: SITE.name },
  description: SITE.description,
  alternates: { canonical: `${getSiteUrl()}/` },
};

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10">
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
                Learn more
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
