import { z } from "zod";
import type { StaffRole } from "@/lib/auth/permissions";
import {
  nextActions,
  ORDER_STATUSES,
  parseOrderPage,
  statusLabel,
  type AdminOrderDetail,
  type OrderAction,
  type OrderStatus,
} from "@/lib/orders/order";

// Staff order board (012). Pure, no I/O. The page reads with the viewer's
// session, so RLS decides which orders each role sees; the quick button only
// posts to change_order_status, which re-checks role, branch and move (012 P1).

export type BoardStatus = OrderStatus | "all";

/** Tabs of the board, in order; "All" is last. */
export const BOARD_TABS: readonly { value: BoardStatus; label: string }[] = [
  ...ORDER_STATUSES,
  { value: "all", label: "All" },
];

/** The board opens on Pending (012 N4); only "All" is spelled out in the address. */
export const DEFAULT_BOARD_STATUS: BoardStatus = "pending";

export const BOARD_SEARCH_MAX = 30;

export type BoardParams = {
  status: BoardStatus;
  /** Lower-case branch id, or null for every branch the viewer can see. */
  branch: string | null;
  /** Trimmed search text, up to BOARD_SEARCH_MAX characters ("" = none). */
  q: string;
  page: number;
};

type RawParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const statusParam = z.enum(BOARD_TABS.map((tab) => tab.value) as [BoardStatus, ...BoardStatus[]]);

/** `?status=&branch=&q=&page=` from the address bar. Junk falls back to the defaults. */
export function parseBoardParams(raw: RawParams): BoardParams {
  const status = statusParam.safeParse(first(raw.status));
  const branch = z.uuid().safeParse(first(raw.branch));
  return {
    status: status.success ? status.data : DEFAULT_BOARD_STATUS,
    branch: branch.success ? branch.data.toLowerCase() : null,
    q: (first(raw.q) ?? "").trim().slice(0, BOARD_SEARCH_MAX).trim(),
    page: parseOrderPage(raw.page),
  };
}

export type BoardSearch =
  | { column: "number"; pattern: string }
  | { column: "customer_phone"; pattern: string };

/**
 * The `ilike` filter for the search box, or null when the text is neither an
 * order number nor a phone number worth searching.
 * - Order number (`WEB-2026-000123`, any case; `2026-000123` also works):
 *   contains match on `number`.
 * - Phone (at least 4 digits; spaces, `+` and `-` allowed): the digits with a
 *   wildcard between them, so `03001234567` finds `0300-1234567`. A short query
 *   can also match a number whose digits merely appear in that order.
 */
export function boardSearch(q: string): BoardSearch | null {
  const text = q.trim();
  if (text === "") return null;

  if (/^web/i.test(text)) {
    const compact = text.replace(/\s+/g, "").toUpperCase();
    if (!/^[A-Z0-9-]+$/.test(compact)) return null;
    return { column: "number", pattern: `%${compact.replace(/^WEB(?=\d)/, "WEB-")}%` };
  }
  if (/^\d{4}-\d{1,6}$/.test(text)) return { column: "number", pattern: `%${text}%` };

  if (!/^[0-9+ -]+$/.test(text)) return null;
  const digits = text.replace(/\D/g, "");
  if (digits.length < 4) return null;
  return { column: "customer_phone", pattern: `%${digits.split("").join("%")}%` };
}

/** `/admin/orders` address for the given filters; defaults are left out. */
export function boardHref(current: BoardParams, changes: Partial<BoardParams> = {}): string {
  // Changing a filter starts again from page 1.
  const filterChanged = "status" in changes || "branch" in changes || "q" in changes;
  const next: BoardParams = { ...current, ...changes, page: changes.page ?? (filterChanged ? 1 : current.page) };

  const query = new URLSearchParams();
  if (next.status !== DEFAULT_BOARD_STATUS) query.set("status", next.status);
  if (next.branch) query.set("branch", next.branch);
  if (next.q) query.set("q", next.q);
  if (next.page > 1) query.set("page", String(next.page));
  const text = query.toString();
  return text ? `/admin/orders?${text}` : "/admin/orders";
}

const QUICK_TARGETS: readonly OrderAction["to"][] = ["processing", "ready", "dispatched", "completed"];

type QuickOrder = Pick<AdminOrderDetail, "status" | "fulfilment" | "paymentMethod" | "branchId" | "paymentProofStatus">;

/**
 * The one "next step" button of a board row (012 D3): the forward move to
 * Processing, Ready, Dispatched or Completed. Confirm and Cancel stay on the
 * order page (they may need a branch, a slip or a reason), so a Pending order
 * has none. Role and branch limits come from `nextActions`.
 */
export function quickNextAction(order: QuickOrder, role: StaffRole, branchIds: readonly string[]): OrderAction | null {
  const action = nextActions(order, role, branchIds).find((candidate) => candidate.kind === "forward");
  if (!action) return null;
  if (!QUICK_TARGETS.includes(action.to) || action.blocked || action.needsBranch || action.reasonRequired) return null;
  return action;
}

// A Pakistani number without the leading 0: a mobile has 10 digits, a landline 9 or 10.
const NATIONAL_DIGITS = /^\d{9,10}$/;

/**
 * WhatsApp click-to-chat link for a customer (012 D4). The phone is reduced to
 * its digits; a leading 92 is kept, a leading 0 becomes 92, anything else
 * gets no link. The message names the order and its status; with `trackUrl`
 * it also tells the customer where to follow the order (013 P6). Still a plain
 * wa.me link: no API, no cost.
 */
export function whatsappLink(
  phone: string,
  orderNumber: string,
  status: OrderStatus,
  trackUrl?: string,
): string | null {
  const digits = phone.replace(/\D/g, "");
  let international: string;
  if (digits.startsWith("92")) international = digits;
  else if (digits.startsWith("0") && !digits.startsWith("00")) international = `92${digits.slice(1)}`;
  else return null;
  if (!NATIONAL_DIGITS.test(international.slice(2))) return null;

  const base = `Assalam o Alaikum, this is Munzir and Sons about your order ${orderNumber} (status: ${statusLabel(status)}).`;
  const text = trackUrl ? `${base} You can follow it at ${trackUrl} with your order number and phone number.` : base;
  return `https://wa.me/${international}?text=${encodeURIComponent(text)}`;
}

/** Text of the nav badge: nothing at 0, "99+" above 99. */
export function formatBadge(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return count > 99 ? "99+" : String(Math.floor(count));
}
