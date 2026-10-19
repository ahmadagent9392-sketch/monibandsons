import { normaliseCart, type CartLine } from "./order";

// The visitor's cart in browser storage (009 P1). Only product ids and
// quantities are kept. Storage can be missing or throw (private windows,
// blocked site data), so every access is wrapped and the cart then simply
// starts empty. The shape fits React's useSyncExternalStore: getSnapshot
// returns the same array until the stored text changes.

export const CART_STORAGE_KEY = "munzir-cart-v1";
const CHANGE_EVENT = "munzir-cart-change";

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const EMPTY: CartLine[] = [];

export type CartStore = {
  read(): CartLine[];
  /** Saves the cart; false when the browser refused (it still shows in this tab until reload). */
  write(cart: CartLine[]): boolean;
  clear(): void;
  subscribe(listener: () => void): () => void;
  getSnapshot(): CartLine[];
  getServerSnapshot(): CartLine[];
};

export function createCartStore(
  getStorage: () => StorageLike | null,
  events: EventTarget | null,
): CartStore {
  let cachedText: string | null = null;
  let cached: CartLine[] = EMPTY;
  // What this tab last wrote, used when storage refuses the write.
  let memory: CartLine[] | null = null;

  const storage = () => {
    try {
      return getStorage();
    } catch {
      return null;
    }
  };

  const readText = (): string | null => {
    try {
      return storage()?.getItem(CART_STORAGE_KEY) ?? null;
    } catch {
      return null;
    }
  };

  const fromText = (text: string | null): CartLine[] => {
    if (text === null) return EMPTY;
    try {
      const lines = normaliseCart(JSON.parse(text));
      return lines.length === 0 ? EMPTY : lines;
    } catch {
      return EMPTY;
    }
  };

  const notify = () => events?.dispatchEvent(new Event(CHANGE_EVENT));

  const getSnapshot = () => {
    if (memory) return memory;
    const text = readText();
    if (text !== cachedText) {
      cachedText = text;
      cached = fromText(text);
    }
    return cached;
  };

  const write = (cart: CartLine[]): boolean => {
    const lines = normaliseCart(cart);
    let saved = false;
    try {
      const target = storage();
      if (target) {
        if (lines.length === 0) target.removeItem(CART_STORAGE_KEY);
        else target.setItem(CART_STORAGE_KEY, JSON.stringify(lines));
        saved = true;
      }
    } catch {
      saved = false;
    }
    memory = saved ? null : lines.length === 0 ? EMPTY : lines;
    notify();
    return saved;
  };

  return {
    read: () => [...getSnapshot()],
    write,
    clear: () => {
      write([]);
    },
    subscribe(listener) {
      if (!events) return () => {};
      // "storage" fires when another tab changes the cart.
      const onStorage = (event: Event) => {
        const key = (event as StorageEvent).key;
        if (key === null || key === undefined || key === CART_STORAGE_KEY) {
          memory = null;
          listener();
        }
      };
      events.addEventListener(CHANGE_EVENT, listener);
      events.addEventListener("storage", onStorage);
      return () => {
        events.removeEventListener(CHANGE_EVENT, listener);
        events.removeEventListener("storage", onStorage);
      };
    },
    getSnapshot,
    getServerSnapshot: () => EMPTY,
  };
}

/** The cart in this browser. On the server it is always empty. */
export const cartStore: CartStore = createCartStore(
  () => (typeof window === "undefined" ? null : window.localStorage),
  typeof window === "undefined" ? null : window,
);
