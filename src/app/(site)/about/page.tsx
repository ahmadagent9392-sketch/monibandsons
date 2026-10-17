import type { Metadata } from "next";
import Link from "next/link";
import { ABOUT, SITE } from "@/content/site";
import { getSiteUrl } from "@/lib/catalog/public";

export const metadata: Metadata = {
  title: "About us",
  description: `About ${SITE.name}: who we are and what we do.`,
  alternates: { canonical: `${getSiteUrl()}/about` },
};

export default function AboutPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-semibold">{ABOUT.heading}</h1>
      {ABOUT.paragraphs.map((paragraph) => (
        <p key={paragraph} className="mt-4">
          {paragraph}
        </p>
      ))}
      <p className="mt-8">
        <Link href="/#divisions" className="font-medium hover:underline">
          See our divisions
        </Link>
      </p>
    </main>
  );
}
