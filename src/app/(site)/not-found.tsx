import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-16 text-center">
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-muted-foreground">
        We could not find what you were looking for. It may have been removed.
      </p>
      <Link href="/products" className={buttonVariants({ className: "mt-6" })}>
        Browse products
      </Link>
    </main>
  );
}
