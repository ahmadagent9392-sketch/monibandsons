import { describe, expect, it, vi } from "vitest";
import { fetchAllPages } from "./fetch-all";

/** A fake table of `total` rows whose server never returns more than `cap` rows per request. */
const fakeTable = (total: number, cap: number) => {
  const all = Array.from({ length: total }, (_, i) => i);
  return vi.fn(async (from: number, to: number) => ({
    data: all.slice(from, Math.min(to + 1, from + cap)),
    error: null,
  }));
};

describe("fetchAllPages", () => {
  it("reads more than one page", async () => {
    const page = fakeTable(2500, 1000);
    const rows = await fetchAllPages(page);
    expect(rows).toHaveLength(2500);
    expect(rows?.[0]).toBe(0);
    expect(rows?.[2499]).toBe(2499);
    expect(page.mock.calls.map(([from, to]) => [from, to])).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
      [2500, 3499], // the empty page that ends the read
    ]);
  });

  it("returns every row exactly once when the server caps pages below the page size", async () => {
    const rows = await fetchAllPages(fakeTable(1300, 500));
    expect(rows).toHaveLength(1300);
    expect(new Set(rows).size).toBe(1300);
  });

  it("handles exactly one full page", async () => {
    expect(await fetchAllPages(fakeTable(1000, 1000))).toHaveLength(1000);
  });

  it("returns an empty list for an empty table", async () => {
    expect(await fetchAllPages(fakeTable(0, 1000))).toEqual([]);
  });

  it("uses the page size it is given", async () => {
    const page = fakeTable(5, 100);
    expect(await fetchAllPages(page, 2)).toHaveLength(5);
    expect(page.mock.calls[0]).toEqual([0, 1]);
  });

  it("returns null when a page fails, not the rows read so far", async () => {
    const page = vi
      .fn()
      .mockResolvedValueOnce({ data: [1, 2, 3], error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "boom" } });
    expect(await fetchAllPages(page, 3)).toBeNull();
  });

  it("treats a null page as empty", async () => {
    expect(await fetchAllPages(async () => ({ data: null, error: null }))).toEqual([]);
  });
});
