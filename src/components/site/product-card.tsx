import Image from "next/image";
import Link from "next/link";
import { StockBadge } from "@/components/site/stock-badge";
import type { CatalogProduct } from "@/lib/catalog/public";
import { formatPaisa } from "@/lib/money";

export function ProductCard({ product }: { product: CatalogProduct }) {
  return (
    <li className="flex flex-col overflow-hidden rounded-lg border bg-card">
      <Link href={`/products/${product.slug}`} className="flex flex-1 flex-col">
        <div className="relative aspect-square bg-muted">
          {product.imageUrl ? (
            <Image
              src={product.imageUrl}
              alt={product.name}
              fill
              sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
              className="object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-neutral-600 dark:text-neutral-400">
              No image
            </div>
          )}
        </div>
        <div className="flex flex-1 flex-col gap-1 p-3">
          <p className="text-xs text-muted-foreground">{product.categoryName}</p>
          <h2 className="line-clamp-2 text-sm font-medium">{product.name}</h2>
          <p className="mt-auto pt-2 text-sm font-semibold">
            Rs {formatPaisa(product.pricePaisa)}
            <span className="font-normal text-muted-foreground"> / {product.unit}</span>
          </p>
          <div>
            <StockBadge inStock={product.inStock} />
          </div>
        </div>
      </Link>
    </li>
  );
}
