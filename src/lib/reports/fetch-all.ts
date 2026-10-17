// The API returns at most 1000 rows per request (Supabase default), and a stock
// report is branches x products, which can be more. This reads a query page by page
// instead of silently stopping at the cap (005).

const PAGE_SIZE = 1000;
/** Safety stop: more rows than this is treated as a failure, never as a short list. */
const MAX_ROWS = 200_000;

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/**
 * `page(from, to)` runs the query for rows `from..to` (inclusive, like `.range()`).
 * The query must have a stable total order, or rows can repeat or go missing between
 * pages. The next page starts after the rows actually received, so a server that
 * caps a page below `pageSize` still gives every row. Reading stops at an empty
 * page. Returns null if any page fails or MAX_ROWS is passed.
 */
export async function fetchAllPages<T>(
  page: (from: number, to: number) => Page<T>,
  pageSize: number = PAGE_SIZE,
): Promise<T[] | null> {
  const all: T[] = [];
  for (;;) {
    const { data, error } = await page(all.length, all.length + pageSize - 1);
    if (error) return null;
    const rows = data ?? [];
    if (rows.length === 0) return all;
    all.push(...rows);
    if (all.length > MAX_ROWS) return null;
  }
}
