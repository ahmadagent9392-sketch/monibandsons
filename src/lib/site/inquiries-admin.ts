import { z } from "zod";
import { INQUIRY_TOPICS } from "@/lib/site/inquiry";

// Pure helpers for the owner's inquiry list (007 D1/D2). No I/O.

export const INQUIRY_PAGE_SIZE = 50;
// The database never needs more than this many pages at 50 per page.
const MAX_PAGE = 2000;

export type InquiryShow = "new" | "handled" | "all";

export type InquiryListParams = { show: InquiryShow; page: number };

type RawParam = string | string[] | undefined;

const first = (value: RawParam) => (Array.isArray(value) ? value[0] : value);

/** Junk in the address bar falls back to the first page of new inquiries. */
export function parseInquiryParams(raw: { show?: RawParam; page?: RawParam }): InquiryListParams {
  const showRaw = first(raw.show);
  const show: InquiryShow = showRaw === "handled" || showRaw === "all" ? showRaw : "new";

  const pageRaw = first(raw.page);
  const parsed = pageRaw && /^\d{1,5}$/.test(pageRaw) ? Number(pageRaw) : 1;
  const page = Math.min(Math.max(parsed, 1), MAX_PAGE);

  return { show, page };
}

/** Inclusive row range for Supabase `.range()`. */
export function pageRange(page: number): { from: number; to: number } {
  const from = (page - 1) * INQUIRY_PAGE_SIZE;
  return { from, to: from + INQUIRY_PAGE_SIZE - 1 };
}

export function totalInquiryPages(total: number): number {
  return Math.max(1, Math.ceil(total / INQUIRY_PAGE_SIZE));
}

/** Query string for a list link; the defaults are left out. */
export function inquirySearch({ show, page }: InquiryListParams): string {
  const query = new URLSearchParams();
  if (show !== "new") query.set("show", show);
  if (page > 1) query.set("page", String(page));
  const text = query.toString();
  return text ? `?${text}` : "";
}

export function topicLabel(topic: string): string {
  return INQUIRY_TOPICS.find((t) => t.value === topic)?.label ?? topic;
}

/** Date and time in Pakistan time, e.g. "17 Oct 2026, 08:15 pm". */
export function formatReceived(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

export type InquiryRow = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  topic: string;
  message: string;
  createdAt: string;
  handledAt: string | null;
};

const rowSchema = z.object({
  id: z.string(),
  name: z.string(),
  phone: z.string(),
  email: z.string().nullable(),
  topic: z.string(),
  message: z.string(),
  created_at: z.string(),
  handled_at: z.string().nullable(),
});

/** Check the rows from the database; a wrong shape throws instead of a half-empty list. */
export function mapInquiryRows(rows: unknown): InquiryRow[] {
  return z
    .array(rowSchema)
    .parse(rows ?? [])
    .map((r) => ({
      id: r.id,
      name: r.name,
      phone: r.phone,
      email: r.email,
      topic: r.topic,
      message: r.message,
      createdAt: r.created_at,
      handledAt: r.handled_at,
    }));
}

export const inquiryHandledSchema = z.object({
  id: z.uuid(),
  handled: z.enum(["true", "false"]).transform((v) => v === "true"),
});
