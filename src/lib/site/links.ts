// Pure link builders for the public website (007). No I/O.

/**
 * WhatsApp click-to-chat link (not the Business API). Only digits of the number
 * are used; the prefilled text is URL-encoded. Returns null when the number
 * has no digits, so the page can hide the link instead of linking to nothing.
 */
export function whatsappLink(number: string, text?: string): string | null {
  const digits = number.replace(/\D/g, "");
  if (digits.length === 0) return null;
  const base = `https://wa.me/${digits}`;
  const message = text?.trim();
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

/**
 * `tel:` link for a phone number: digits and one leading `+` only. Returns null
 * when there are no digits.
 */
export function telLink(phone: string | null | undefined): string | null {
  const trimmed = phone?.trim() ?? "";
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 0) return null;
  return `tel:${trimmed.startsWith("+") ? "+" : ""}${digits}`;
}

/**
 * Google Maps search link built from a branch's name and address (007 D3). No
 * API key and no coordinates. Returns null when there is no address.
 */
export function mapsLink(address: string | null | undefined, name?: string): string | null {
  const place = [name, address]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part));
  if (!address?.trim()) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.join(", "))}`;
}
