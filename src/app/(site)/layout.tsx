import Link from "next/link";
import { SearchForm } from "@/components/site/search-form";

// Minimal public header and footer (006 P6). Home, about, divisions and contact
// pages come with feature 007.
export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="border-b">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
          <Link href="/" className="text-lg font-semibold">
            Munzir and Sons
          </Link>
          <nav aria-label="Main">
            <Link href="/products" className="text-sm hover:underline">
              Products
            </Link>
          </nav>
          <SearchForm action="/products" className="ml-auto w-full sm:w-72" />
        </div>
      </header>
      <div className="flex-1">{children}</div>
      <footer className="border-t">
        <p className="mx-auto w-full max-w-6xl px-4 py-6 text-sm text-muted-foreground">
          &copy; Munzir and Sons Group
        </p>
      </footer>
    </>
  );
}
