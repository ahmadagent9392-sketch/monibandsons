import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { DIVISIONS, findDivision } from "@/content/site";
import { getSiteUrl } from "@/lib/catalog/public";

// The three divisions are prerendered. Any other slug is "not found" (the
// not-found page carries noindex). dynamicParams is not available with Cache
// Components, so the page itself checks the slug.
export function generateStaticParams() {
  return DIVISIONS.map((division) => ({ slug: division.slug }));
}

export async function generateMetadata({ params }: PageProps<"/divisions/[slug]">): Promise<Metadata> {
  const division = findDivision((await params).slug);
  if (!division) return {};

  return {
    title: division.name,
    description: division.summary,
    alternates: { canonical: `${getSiteUrl()}/divisions/${division.slug}` },
  };
}

export default async function DivisionPage({ params }: PageProps<"/divisions/[slug]">) {
  const division = findDivision((await params).slug);
  if (!division) notFound();

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <nav aria-label="Breadcrumb" className="mb-6 text-sm text-muted-foreground">
        <Link href="/#divisions" className="hover:underline">
          Divisions
        </Link>
      </nav>
      <h1 className="text-3xl font-semibold">{division.name}</h1>
      <p className="mt-2 text-lg text-muted-foreground">{division.summary}</p>
      {division.paragraphs.map((paragraph) => (
        <p key={paragraph} className="mt-4">
          {paragraph}
        </p>
      ))}
      <h2 className="mt-8 text-xl font-semibold">What we offer</h2>
      <ul className="mt-3 list-disc space-y-1 pl-6">
        {division.services.map((service) => (
          <li key={service}>{service}</li>
        ))}
      </ul>
      <Link href="/contact" className={buttonVariants({ className: "mt-8" })}>
        Contact this division
      </Link>
    </main>
  );
}
