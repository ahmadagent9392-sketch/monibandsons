import Link from "next/link";
import { redirect } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { requireSection } from "@/lib/auth/staff";
import {
  formatReceived,
  inquirySearch,
  INQUIRY_PAGE_SIZE,
  mapInquiryRows,
  pageRange,
  parseInquiryParams,
  topicLabel,
  totalInquiryPages,
  type InquiryShow,
} from "@/lib/site/inquiries-admin";
import { telLink } from "@/lib/site/links";
import { createClient } from "@/lib/supabase/server";
import { setInquiryHandled } from "./actions";

const FILTERS: { show: InquiryShow; label: string }[] = [
  { show: "new", label: "New" },
  { show: "handled", label: "Handled" },
  { show: "all", label: "All" },
];

// Website inquiries (007): owner only, newest first. The session client is used,
// so RLS (owner-only SELECT on inquiries) decides what is returned as well.
export default async function InquiriesPage({ searchParams }: PageProps<"/admin/inquiries">) {
  await requireSection("inquiries");
  const params = parseInquiryParams(await searchParams);
  const { from, to } = pageRange(params.page);

  const supabase = await createClient();
  let query = supabase
    .from("inquiries")
    .select("id, name, phone, email, topic, message, created_at, handled_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);
  if (params.show === "new") query = query.is("handled_at", null);
  if (params.show === "handled") query = query.not("handled_at", "is", null);

  const [list, newCount] = await Promise.all([
    query,
    supabase.from("inquiries").select("id", { count: "exact", head: true }).is("handled_at", null),
  ]);

  // A page past the end (an old link, or rows handled meanwhile) makes PostgREST
  // answer "range not satisfiable". Start again from page 1, not an error.
  if (list.error?.code === "PGRST103") {
    redirect(`/admin/inquiries${inquirySearch({ show: params.show, page: 1 })}`);
  }

  const failed = list.error !== null;
  const inquiries = failed ? [] : mapInquiryRows(list.data);
  const total = list.count ?? 0;
  const pages = totalInquiryPages(total);

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-10">
      <h1 className="text-2xl font-semibold">Inquiries</h1>
      <p className="mt-1 text-sm text-zinc-500">Messages sent from the website contact form, newest first.</p>

      <nav aria-label="Filter" className="mt-6 flex flex-wrap gap-2">
        {FILTERS.map((filter) => (
          <Link
            key={filter.show}
            href={`/admin/inquiries${inquirySearch({ show: filter.show, page: 1 })}`}
            aria-current={params.show === filter.show ? "page" : undefined}
            className={buttonVariants({
              variant: params.show === filter.show ? "default" : "outline",
              size: "sm",
            })}
          >
            {filter.label}
            {filter.show === "new" && newCount.count !== null ? ` (${newCount.count})` : ""}
          </Link>
        ))}
      </nav>

      {failed && (
        <p role="alert" className="mt-6 text-sm text-red-600">
          Could not load inquiries.
        </p>
      )}

      {!failed && total === 0 && (
        <p className="mt-6 text-zinc-600 dark:text-zinc-400">
          {params.show === "new"
            ? "No new inquiries."
            : params.show === "handled"
              ? "No handled inquiries yet."
              : "No inquiries yet."}
        </p>
      )}

      {!failed && total > 0 && inquiries.length === 0 && (
        <p className="mt-6 text-zinc-600 dark:text-zinc-400">Nothing on this page.</p>
      )}

      <ul className="mt-6 space-y-4">
        {inquiries.map((inquiry) => {
          const tel = telLink(inquiry.phone);
          return (
            <li key={inquiry.id} className="rounded-lg border p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold">{inquiry.name}</h2>
                  <p className="text-sm text-zinc-500">
                    {formatReceived(inquiry.createdAt)} · {topicLabel(inquiry.topic)}
                  </p>
                </div>
                <p
                  className={
                    inquiry.handledAt ? "text-sm text-zinc-500" : "text-sm font-medium text-amber-700 dark:text-amber-400"
                  }
                >
                  {inquiry.handledAt ? `Handled ${formatReceived(inquiry.handledAt)}` : "New"}
                </p>
              </div>

              <p className="mt-3 text-sm">
                {tel ? (
                  <a href={tel} className="hover:underline">
                    {inquiry.phone}
                  </a>
                ) : (
                  inquiry.phone
                )}
                {inquiry.email && (
                  <>
                    {" · "}
                    <a href={`mailto:${inquiry.email}`} className="hover:underline">
                      {inquiry.email}
                    </a>
                  </>
                )}
              </p>

              {/* Visitor text: shown as plain text only, line breaks kept. */}
              <p className="mt-3 whitespace-pre-wrap break-words text-sm">{inquiry.message}</p>

              <form action={setInquiryHandled} className="mt-4">
                <input type="hidden" name="id" value={inquiry.id} />
                <input type="hidden" name="handled" value={inquiry.handledAt ? "false" : "true"} />
                <Button type="submit" variant="outline" size="sm">
                  {inquiry.handledAt ? "Mark as new" : "Mark as handled"}
                </Button>
              </form>
            </li>
          );
        })}
      </ul>

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-8 flex items-center justify-between gap-3">
          {params.page > 1 ? (
            <Link
              href={`/admin/inquiries${inquirySearch({ ...params, page: params.page - 1 })}`}
              className={buttonVariants({ variant: "outline" })}
            >
              Previous
            </Link>
          ) : (
            <span />
          )}
          <p className="text-sm text-zinc-500">
            Page {params.page} of {pages} · {INQUIRY_PAGE_SIZE} per page
          </p>
          {params.page < pages ? (
            <Link
              href={`/admin/inquiries${inquirySearch({ ...params, page: params.page + 1 })}`}
              className={buttonVariants({ variant: "outline" })}
            >
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </main>
  );
}
