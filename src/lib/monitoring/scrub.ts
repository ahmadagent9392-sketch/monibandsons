// Keeps customer details out of error reports (014 P4). Anything that reaches
// Sentry passes through scrubEvent / scrubBreadcrumb first: request bodies, form
// data, cookies, headers, query strings, the user and free-form extras are dropped,
// and phone-like numbers in the remaining text are masked.

const MASK = "[phone]";

// 9 to 14 digits, with single spaces or hyphens between them, not glued to a word
// or a hyphen. So "03001234567", "0300-1234567" and "+92 300 1234567" match, while
// the parts of an order number such as "WEB-2026-000123" (each preceded by a
// hyphen) do not.
const PHONE_LIKE = /(?<![\w-])\+?\d(?:[ -]?\d){8,13}(?![\w-])/g;

export function maskPhones(text: string): string {
  return text.replace(PHONE_LIKE, MASK);
}

/** The path of a URL without its query string or fragment. Not a URL at all: masked as text. */
export function stripQuery(url: string): string {
  const cut = url.search(/[?#]/);
  return maskPhones(cut === -1 ? url : url.slice(0, cut));
}

type Frame = { vars?: unknown } & Record<string, unknown>;
type ExceptionValue = { value?: string; stacktrace?: { frames?: Frame[] } } & Record<string, unknown>;
export type ScrubbableEvent = {
  message?: string;
  request?: { url?: string } & Record<string, unknown>;
  exception?: { values?: ExceptionValue[] };
  breadcrumbs?: Breadcrumb[];
  user?: unknown;
  extra?: unknown;
  contexts?: Record<string, unknown>;
  transaction?: string;
} & Record<string, unknown>;

export type Breadcrumb = { message?: string; data?: unknown } & Record<string, unknown>;

export function scrubBreadcrumb<T extends Breadcrumb>(crumb: T): T {
  const { data: _data, ...rest } = crumb;
  void _data;
  return (typeof rest.message === "string" ? { ...rest, message: maskPhones(rest.message) } : rest) as T;
}

export function scrubEvent<T extends ScrubbableEvent>(event: T): T {
  const scrubbed: ScrubbableEvent = { ...event };

  // Who the visitor is, and anything attached by hand.
  delete scrubbed.user;
  delete scrubbed.extra;

  // The request: only the method and the path survive.
  if (scrubbed.request) {
    const { method, url } = scrubbed.request as { method?: unknown; url?: unknown };
    scrubbed.request = {
      ...(typeof method === "string" ? { method } : {}),
      ...(typeof url === "string" ? { url: stripQuery(url) } : {}),
    };
  }

  if (typeof scrubbed.message === "string") scrubbed.message = maskPhones(scrubbed.message);
  if (typeof scrubbed.transaction === "string") scrubbed.transaction = stripQuery(scrubbed.transaction);

  if (scrubbed.exception?.values) {
    scrubbed.exception = {
      ...scrubbed.exception,
      values: scrubbed.exception.values.map((entry) => ({
        ...entry,
        ...(typeof entry.value === "string" ? { value: maskPhones(entry.value) } : {}),
        ...(entry.stacktrace?.frames
          ? {
              stacktrace: {
                ...entry.stacktrace,
                // Local variables in a frame can hold anything a visitor typed.
                frames: entry.stacktrace.frames.map(({ vars: _vars, ...frame }) => {
                  void _vars;
                  return frame;
                }),
              },
            }
          : {}),
      })),
    };
  }

  if (scrubbed.breadcrumbs) scrubbed.breadcrumbs = scrubbed.breadcrumbs.map(scrubBreadcrumb);

  // Free-form contexts (for example the request body of a server action) are dropped,
  // keeping only the small fixed ones that describe the runtime.
  if (scrubbed.contexts) {
    const keep = ["runtime", "os", "browser", "device", "app", "culture", "trace"];
    scrubbed.contexts = Object.fromEntries(Object.entries(scrubbed.contexts).filter(([key]) => keep.includes(key)));
  }

  return scrubbed as T;
}
