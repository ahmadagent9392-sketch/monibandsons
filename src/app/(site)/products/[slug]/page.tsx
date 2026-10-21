import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AddToCart } from "@/components/site/add-to-cart";
import { StockBadge } from "@/components/site/stock-badge";
import { buildProductJsonLd, getSiteUrl } from "@/lib/catalog/public";
import { getProduct, searchProducts } from "@/lib/catalog/public-data";
import { formatPaisa } from "@/lib/money";

// The first page of products is prerendered. Other slugs render on request: an
// unknown or inactive product (or one in an inactive category) is "not found".
export async function generateStaticParams() {
  const { products } = await searchProducts(null, null, 1);
  return products.map((product) => ({ slug: product.slug }));
}

const SEO_DESCRIPTION_LENGTH = 160;

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const product = await getProduct((await params).slug);
  if (!product) return {};

  const summary = product.description?.replace(/\s+/g, " ").trim();
  const description = summary
    ? summary.length > SEO_DESCRIPTION_LENGTH
      ? `${summary.slice(0, SEO_DESCRIPTION_LENGTH - 1).trimEnd()}…`
      : summary
    : `${product.name} from Munzir and Sons: Rs ${formatPaisa(product.pricePaisa)} per ${product.unit}.`;
  const url = `${getSiteUrl()}/products/${product.slug}`;

  return {
    title: product.name,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      title: product.name,
      description,
      url,
      ...(product.imageUrl ? { images: [{ url: product.imageUrl }] } : {}),
    },
  };
}

export default async function ProductPage({ params }: PageProps<"/products/[slug]">) {
  const product = await getProduct((await params).slug);
  if (!product) notFound();

  const jsonLd = buildProductJsonLd(product, getSiteUrl());

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8">
      <nav aria-label="Breadcrumb" className="mb-6 text-sm text-muted-foreground">
        <Link href="/products" className="hover:underline">
          Products
        </Link>
        {" / "}
        <Link href={`/categories/${product.categorySlug}`} className="hover:underline">
          {product.categoryName}
        </Link>
      </nav>

      <div className="grid gap-8 md:grid-cols-2">
        <div className="relative aspect-square overflow-hidden rounded-lg border bg-muted">
          {product.imageUrl ? (
            <Image
              src={product.imageUrl}
              alt={product.name}
              fill
              priority
              sizes="(min-width: 768px) 50vw, 100vw"
              className="object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-neutral-600 dark:text-neutral-400">
              No image
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <h1 className="text-2xl font-semibold">{product.name}</h1>
          <p className="text-2xl font-semibold">
            Rs {formatPaisa(product.pricePaisa)}
            <span className="text-base font-normal text-muted-foreground"> / {product.unit}</span>
          </p>
          <div>
            <StockBadge inStock={product.inStock} />
          </div>
          {/* Only in-stock products can be ordered (009 D4). */}
          {product.inStock && <AddToCart productId={product.id} />}
          {product.description && (
            <p className="whitespace-pre-line text-sm leading-6">{product.description}</p>
          )}
        </div>
      </div>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
    </main>
  );
}
