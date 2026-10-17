import Link from "next/link";
import { getCategories } from "@/lib/catalog/public-data";
import { cn } from "@/lib/utils";

export async function CategoryNav({ activeSlug }: { activeSlug: string | null }) {
  const categories = await getCategories();
  if (categories.length === 0) return null;

  const chip = (active: boolean) =>
    cn(
      "rounded-full border px-3 py-1 text-sm",
      active ? "bg-primary text-primary-foreground" : "hover:bg-muted",
    );

  return (
    <nav aria-label="Categories" className="mb-6 flex flex-wrap gap-2">
      <Link href="/products" className={chip(activeSlug === null)} aria-current={activeSlug === null ? "page" : undefined}>
        All
      </Link>
      {categories.map((category) => (
        <Link
          key={category.id}
          href={`/categories/${category.slug}`}
          className={chip(activeSlug === category.slug)}
          aria-current={activeSlug === category.slug ? "page" : undefined}
        >
          {category.name}
        </Link>
      ))}
    </nav>
  );
}
