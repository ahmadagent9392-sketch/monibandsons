import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const sendMail = vi.fn();
const createTransport = vi.fn<(options: unknown) => { sendMail: typeof sendMail }>(() => ({ sendMail }));
vi.mock("nodemailer", () => ({ default: { createTransport: (options: unknown) => createTransport(options) } }));

import { buildOrderAlertEmail, sendOrderAlert, type OrderAlert } from "./order-email";

const order: OrderAlert = {
  id: "55555555-5555-4555-8555-555555555555",
  number: "WEB-2026-000123",
  totalPaisa: 450050,
  customerName: "Ali Khan",
  customerPhone: "0300 1234567",
  fulfilment: "pickup",
  paymentMethod: "bank_transfer",
  shopName: "Main shop",
  placedAt: "2026-10-20T08:30:00.000Z",
};

const MAIL_ENV = {
  SMTP_HOST: "smtp.example.com",
  SMTP_PORT: "465",
  SMTP_USER: "alerts@example.com",
  SMTP_PASS: "app-password-secret",
  ORDER_ALERT_EMAIL: "owner@example.com",
};
const KEYS = Object.keys(MAIL_ENV);
let saved: Record<string, string | undefined>;

beforeEach(() => {
  saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
  Object.assign(process.env, MAIL_ENV);
  sendMail.mockReset();
  sendMail.mockResolvedValue({});
  createTransport.mockClear();
});

afterEach(() => {
  for (const key of KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  vi.restoreAllMocks();
});

describe("buildOrderAlertEmail", () => {
  const mail = buildOrderAlertEmail(order, "https://munzir.example/");

  it("names the order and total in the subject", () => {
    expect(mail.subject).toBe("New order WEB-2026-000123 (Rs 4,500.50)");
  });

  it("holds every field of P3 and a link to the admin order", () => {
    for (const part of ["WEB-2026-000123", "Ali Khan", "0300 1234567", "Pickup: Main shop", "Bank transfer", "Rs 4,500.50"]) {
      expect(mail.text).toContain(part);
      expect(mail.html).toContain(part);
    }
    expect(mail.text).toContain("20 Oct 2026");
    expect(mail.text).toContain(`https://munzir.example/admin/orders/${order.id}`);
    expect(mail.html).toContain(`href="https://munzir.example/admin/orders/${order.id}"`);
  });

  it("says Delivery for a delivery order and shows no product lines", () => {
    const delivery = buildOrderAlertEmail({ ...order, fulfilment: "delivery", shopName: null }, "http://x");
    expect(delivery.text).toContain("Pickup / delivery: Delivery");
    expect(delivery.text).not.toMatch(/Product|Qty/);
  });

  it("escapes customer text in the HTML and keeps it out of the subject", () => {
    const evil = buildOrderAlertEmail({ ...order, customerName: '<script>alert("x")</script>\nBcc: a@b.c' }, "http://x");
    expect(evil.html).not.toContain("<script>");
    expect(evil.html).toContain("&lt;script&gt;");
    expect(evil.subject).not.toContain("script");
    expect(evil.text).not.toMatch(/\nBcc:/);
  });
});

describe("sendOrderAlert", () => {
  it("sends one email from the SMTP user to the alert address", async () => {
    await sendOrderAlert(order, "https://munzir.example");
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: "smtp.example.com",
        port: 465,
        secure: true,
        auth: { user: "alerts@example.com", pass: "app-password-secret" },
      }),
    );
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "alerts@example.com",
        to: "owner@example.com",
        subject: expect.stringContaining("WEB-2026-000123"),
        text: expect.any(String),
        html: expect.any(String),
      }),
    );
  });

  it("uses STARTTLS settings for port 587", async () => {
    process.env.SMTP_PORT = "587";
    await sendOrderAlert(order, "http://x");
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ port: 587, secure: false }));
  });

  it.each(KEYS)("sends nothing and only warns when %s is missing", async (key) => {
    delete process.env[key];
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(sendOrderAlert(order, "http://x")).resolves.toBeUndefined();
    expect(createTransport).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("sends nothing when the alert address or port is malformed", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    process.env.ORDER_ALERT_EMAIL = "not-an-address";
    await sendOrderAlert(order, "http://x");
    process.env.ORDER_ALERT_EMAIL = MAIL_ENV.ORDER_ALERT_EMAIL;
    process.env.SMTP_PORT = "abc";
    await sendOrderAlert(order, "http://x");
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("never throws and never logs the password when the send fails", async () => {
    sendMail.mockRejectedValue(new Error("Invalid login: 535 Authentication failed"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(sendOrderAlert(order, "http://x")).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(error.mock.calls)).toContain("535");
    expect(JSON.stringify(error.mock.calls)).not.toContain("app-password-secret");
  });

  it("never throws when the transport cannot even be created", async () => {
    createTransport.mockImplementationOnce(() => {
      throw new Error("bad options");
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(sendOrderAlert(order, "http://x")).resolves.toBeUndefined();
  });
});
