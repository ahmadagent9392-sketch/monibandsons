import { describe, expect, it, vi } from "vitest";
import { CART_STORAGE_KEY, createCartStore } from "./cart-store";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

describe("cart store", () => {
  it("starts empty, saves, reads back and clears", () => {
    const storage = memoryStorage();
    const store = createCartStore(() => storage, new EventTarget());
    expect(store.read()).toEqual([]);

    expect(store.write([{ productId: A, quantity: 2 }])).toBe(true);
    expect(JSON.parse(storage.items.get(CART_STORAGE_KEY)!)).toEqual([{ productId: A, quantity: 2 }]);
    expect(store.read()).toEqual([{ productId: A, quantity: 2 }]);

    store.clear();
    expect(storage.items.has(CART_STORAGE_KEY)).toBe(false);
    expect(store.read()).toEqual([]);
  });

  it("cleans what it saves and what it reads", () => {
    const storage = memoryStorage();
    const store = createCartStore(() => storage, new EventTarget());
    store.write([
      { productId: A.toUpperCase(), quantity: 1 },
      { productId: A, quantity: 1 },
      { productId: "bad", quantity: 1 },
    ]);
    expect(store.read()).toEqual([{ productId: A, quantity: 2 }]);

    storage.items.set(CART_STORAGE_KEY, "{not json");
    expect(store.read()).toEqual([]);
    storage.items.set(CART_STORAGE_KEY, JSON.stringify([{ productId: B, quantity: 5000 }, { productId: B, quantity: 3 }]));
    expect(store.read()).toEqual([{ productId: B, quantity: 3 }]);
  });

  it("returns the same snapshot until the stored text changes", () => {
    const storage = memoryStorage();
    const store = createCartStore(() => storage, new EventTarget());
    const empty = store.getSnapshot();
    expect(store.getSnapshot()).toBe(empty);
    expect(store.getServerSnapshot()).toBe(store.getServerSnapshot());

    store.write([{ productId: A, quantity: 1 }]);
    const first = store.getSnapshot();
    expect(first).not.toBe(empty);
    expect(store.getSnapshot()).toBe(first);

    store.write([{ productId: A, quantity: 2 }]);
    expect(store.getSnapshot()).not.toBe(first);
  });

  it("tells subscribers about its own writes and other tabs, and stops after unsubscribe", () => {
    const events = new EventTarget();
    const storage = memoryStorage();
    const store = createCartStore(() => storage, events);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.write([{ productId: A, quantity: 1 }]);
    expect(listener).toHaveBeenCalledTimes(1);

    events.dispatchEvent(Object.assign(new Event("storage"), { key: CART_STORAGE_KEY }));
    expect(listener).toHaveBeenCalledTimes(2);
    events.dispatchEvent(Object.assign(new Event("storage"), { key: "something-else" }));
    expect(listener).toHaveBeenCalledTimes(2);
    // key null = the other tab cleared all storage.
    events.dispatchEvent(Object.assign(new Event("storage"), { key: null }));
    expect(listener).toHaveBeenCalledTimes(3);

    unsubscribe();
    store.write([]);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("keeps the cart in this tab when storage refuses, and never throws", () => {
    const store = createCartStore(
      () => ({
        getItem: () => {
          throw new Error("blocked");
        },
        setItem: () => {
          throw new Error("quota");
        },
        removeItem: () => {
          throw new Error("blocked");
        },
      }),
      new EventTarget(),
    );
    expect(store.read()).toEqual([]);
    expect(store.write([{ productId: A, quantity: 1 }])).toBe(false);
    expect(store.read()).toEqual([{ productId: A, quantity: 1 }]);
    expect(() => store.clear()).not.toThrow();
    expect(store.read()).toEqual([]);
  });

  it("works with no storage and no window at all (server)", () => {
    const store = createCartStore(() => {
      throw new Error("no window");
    }, null);
    expect(store.read()).toEqual([]);
    expect(store.write([{ productId: A, quantity: 1 }])).toBe(false);
    expect(store.subscribe(() => {})).toBeTypeOf("function");
  });
});
