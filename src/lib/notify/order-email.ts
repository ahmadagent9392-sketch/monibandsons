import "server-only";
import nodemailer from "nodemailer";
import { getMailEnv } from "@/lib/env";
import { formatPaisa } from "@/lib/money";
import { fulfilmentLabel, paymentLabel, type Fulfilment, type PaymentMethod } from "@/lib/orders/order";
import { formatReceived } from "@/lib/site/inquiries-admin";

// New-order email (012 D1, P3, P4). Sent by the server after place_order saved
// the order. Best effort: it never throws, and a failure only reaches the server log.

export type OrderAlert = {
  id: string;
  number: string;
  totalPaisa: number;
  customerName: string;
  customerPhone: string;
  fulfilment: Fulfilment;
  paymentMethod: PaymentMethod;
  /** The picked pickup shop; null for delivery. */
  shopName: string | null;
  /** When the order was saved (ISO). */
  placedAt: string;
};

export type OrderAlertEmail = { subject: string; text: string; html: string };

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

/** One line of plain text: customer text can never add lines of its own. */
const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

/** The email for one new order. Pure; customer text is escaped in the HTML part and kept out of the subject. */
export function buildOrderAlertEmail(order: OrderAlert, siteUrl: string): OrderAlertEmail {
  const link = `${siteUrl.replace(/\/+$/, "")}/admin/orders/${order.id}`;
  const where = order.fulfilment === "pickup" ? `Pickup: ${order.shopName ?? "unknown shop"}` : fulfilmentLabel("delivery");
  const rows: [string, string][] = [
    ["Order", order.number],
    ["Placed", formatReceived(order.placedAt)],
    ["Customer", oneLine(order.customerName)],
    ["Phone", oneLine(order.customerPhone)],
    ["Pickup / delivery", oneLine(where)],
    ["Payment", paymentLabel(order.paymentMethod)],
    ["Total", `Rs ${formatPaisa(order.totalPaisa)}`],
  ];

  const text = [
    `A new order was placed on the website.`,
    "",
    ...rows.map(([label, value]) => `${label}: ${value}`),
    "",
    `Open it: ${link}`,
  ].join("\n");

  const html = [
    `<p>A new order was placed on the website.</p>`,
    `<table cellpadding="4" style="border-collapse:collapse">`,
    ...rows.map(([label, value]) => `<tr><th align="left">${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`),
    `</table>`,
    `<p><a href="${escapeHtml(link)}">Open the order</a></p>`,
  ].join("");

  return { subject: `New order ${order.number} (Rs ${formatPaisa(order.totalPaisa)})`, text, html };
}

/**
 * Sends the alert to ORDER_ALERT_EMAIL. Without the mail settings nothing is
 * sent (a warning is logged); any failure is logged without the settings and
 * never thrown, so the order is never affected (012 P4).
 */
export async function sendOrderAlert(order: OrderAlert, siteUrl: string): Promise<void> {
  const env = getMailEnv();
  if (!env) {
    console.warn("New-order email not sent: the mail settings are missing.");
    return;
  }
  try {
    const mail = buildOrderAlertEmail(order, siteUrl);
    const transport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
    await transport.sendMail({ from: env.SMTP_USER, to: env.ORDER_ALERT_EMAIL, ...mail });
  } catch (error) {
    console.error("New-order email failed:", error instanceof Error ? error.message : "unknown error");
  }
}
