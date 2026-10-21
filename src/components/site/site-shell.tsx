import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { CartLink } from "@/components/site/cart-link";
import { SearchForm } from "@/components/site/search-form";
import { DIVISIONS, SITE, WHATSAPP } from "@/content/site";
import { getSiteUrl } from "@/lib/catalog/public";
import { whatsappLink } from "@/lib/site/links";

// Default metadata for the public site (shared by the (site) and (track) layouts, 013 P4). metadataBase makes relative URLs absolute.
export const siteMetadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: { default: SITE.name, template: `%s | ${SITE.name}` },
  description: SITE.description,
};

const NAV = [
  { href: "/", label: "Home" },
  { href: "/products", label: "Products" },
  { href: "/#divisions", label: "Divisions" },
  { href: "/about", label: "About" },
  { href: "/contact", label: "Contact" },
] as const;

export function SiteShell({ children }: { children: ReactNode }) {
  const whatsapp = whatsappLink(WHATSAPP.number, WHATSAPP.message);

  return (
    <>
      <header className="border-b">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
          <Link href="/" className="text-lg font-semibold">
            {SITE.name}
          </Link>
          <nav aria-label="Main" className="flex flex-wrap gap-x-4 gap-y-1">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href} className="text-sm hover:underline">
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex w-full items-center gap-4 sm:w-auto">
            <SearchForm action="/products" className="w-full sm:w-72" />
            <CartLink />
          </div>
        </div>
      </header>
      <div className="flex-1">{children}</div>
      <footer className="border-t">
        <div className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-8 text-sm sm:grid-cols-3">
          <div>
            <p className="font-semibold">{SITE.name}</p>
            <p className="mt-2 text-muted-foreground">&copy; Munzir and Sons Group</p>
          </div>
          <nav aria-label="Divisions">
            <p className="font-semibold">Our divisions</p>
            <ul className="mt-2 space-y-1">
              {DIVISIONS.map((division) => (
                <li key={division.slug}>
                  <Link href={`/divisions/${division.slug}`} className="hover:underline">
                    {division.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div>
            <p className="font-semibold">Get in touch</p>
            <ul className="mt-2 space-y-1">
              <li>
                <Link href="/contact" className="hover:underline">
                  Contact and shops
                </Link>
              </li>
              <li>
                <Link href="/track" className="hover:underline">
                  Track your order
                </Link>
              </li>
              <li>
                <Link href="/payment-slip" className="hover:underline">
                  Upload payment slip
                </Link>
              </li>
              {whatsapp && (
                <li>
                  <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="hover:underline">
                    Chat on WhatsApp
                  </a>
                </li>
              )}
            </ul>
          </div>
        </div>
      </footer>
    </>
  );
}
