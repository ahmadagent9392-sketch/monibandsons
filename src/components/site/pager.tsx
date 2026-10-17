import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { listSearch, totalPages, type CatalogParams } from "@/lib/catalog/public";

export function Pager({
  basePath,
  params,
  total,
}: {
  basePath: string;
  params: CatalogParams;
  total: number;
}) {
  const pages = totalPages(total);
  if (pages <= 1) return null;

  const href = (page: number) => `${basePath}${listSearch({ ...params, page })}`;

  return (
    <nav aria-label="Pages" className="mt-8 flex items-center justify-between gap-3">
      {params.page > 1 ? (
        <Link href={href(params.page - 1)} rel="prev" className={buttonVariants({ variant: "outline" })}>
          Previous
        </Link>
      ) : (
        <span />
      )}
      <p className="text-sm text-muted-foreground">
        Page {params.page} of {pages}
      </p>
      {params.page < pages ? (
        <Link href={href(params.page + 1)} rel="next" className={buttonVariants({ variant: "outline" })}>
          Next
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
