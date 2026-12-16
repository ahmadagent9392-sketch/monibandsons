import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

// Shown inside the staff area when a record does not exist (an old link, a
// deleted product, a mistyped id). The staff menu stays (QA-01); without this the
// bare framework 404 replaced the whole admin.
export default function AdminNotFound() {
  return (
    <div className="mx-auto max-w-md p-8 py-16 text-center">
      <h1 className="text-2xl font-semibold">Not found</h1>
      <p className="mt-2 text-muted-foreground">
        This record does not exist or was removed. Check the link, or go back to the list.
      </p>
      <Link href="/admin" className={buttonVariants({ className: "mt-6" })}>
        Back to the dashboard
      </Link>
    </div>
  );
}
