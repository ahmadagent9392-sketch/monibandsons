"use client";

import { useActionState, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatPaisa, parseRupeesToPaisa } from "@/lib/money";
import { formatQuantity, isZeroQuantity, parseQuantity } from "@/lib/quantity";
import type { SaleFormState } from "@/lib/sales/schema";
import { computeTotals } from "@/lib/sales/totals";

type Product = { id: string; name: string; unit: string; pricePaisa: number };
type CartLine = { productId: string; quantity: string };

type Props = {
  action: (prev: SaleFormState, formData: FormData) => Promise<SaleFormState>;
  branches: { id: string; name: string }[];
  products: Product[];
  /** branch id -> product id -> quantity on hand (decimal string). Display only. */
  onHand: Record<string, Record<string, string>>;
  canDiscount: boolean;
  defaultBranchId: string;
};

const selectClass = "h-9 w-full rounded-md border bg-transparent px-3 text-sm";

export function PosForm({ action, branches, products, onHand, canDiscount, defaultBranchId }: Props) {
  const [state, formAction, pending] = useActionState(action, undefined);
  const [branchId, setBranchId] = useState(defaultBranchId);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [search, setSearch] = useState("");
  const [discount, setDiscount] = useState("");
  const [cash, setCash] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const fieldError = (name: string) => state?.fieldErrors?.[name]?.[0];

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const stockHere = onHand[branchId] ?? {};

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    const inCart = new Set(cart.map((l) => l.productId));
    return products.filter((p) => !inCart.has(p.id) && p.name.toLowerCase().includes(q)).slice(0, 8);
  }, [search, cart, products]);

  const addProduct = (productId: string) => {
    setCart((current) => [...current, { productId, quantity: "1" }]);
    setSearch("");
  };
  const setQuantity = (productId: string, quantity: string) =>
    setCart((current) => current.map((l) => (l.productId === productId ? { ...l, quantity } : l)));
  const removeProduct = (productId: string) =>
    setCart((current) => current.filter((l) => l.productId !== productId));

  // Preview only: create_invoice recomputes everything from its own prices.
  const discountPaisa = discount.trim() === "" ? 0 : parseRupeesToPaisa(discount);
  const cashPaisa = cash.trim() === "" ? null : parseRupeesToPaisa(cash);
  const pricedLines = cart.map((l) => {
    const product = productById.get(l.productId);
    const quantity = parseQuantity(l.quantity);
    const valid = product !== undefined && quantity !== null && !isZeroQuantity(quantity);
    return { line: l, product, quantity, valid };
  });
  const ready =
    pricedLines.length > 0 &&
    pricedLines.every((l) => l.valid) &&
    discountPaisa !== null &&
    (cash.trim() === "" || cashPaisa !== null);
  const totals = ready
    ? computeTotals(
        pricedLines.map((l) => ({ quantity: l.quantity!, unitPricePaisa: l.product!.pricePaisa })),
        discountPaisa,
        cashPaisa,
      )
    : null;
  const canSubmit =
    totals !== null && !totals.discountTooLarge && cashPaisa !== null && !totals.cashShort;

  return (
    <form action={formAction} className="grid gap-8 lg:grid-cols-[1fr_20rem]">
      <input type="hidden" name="branchId" value={branchId} />
      {cart.map((l) => (
        <span key={l.productId} hidden>
          <input type="hidden" name="productId" value={l.productId} />
          <input type="hidden" name="quantity" value={l.quantity} />
        </span>
      ))}

      <div className="space-y-6">
        <div className="space-y-2">
          <Label htmlFor="branch">Branch</Label>
          <select
            id="branch"
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            className={selectClass}
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          {fieldError("branchId") && (
            <p className="text-sm text-red-600">{fieldError("branchId")}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="search">Add a product</Label>
          <Input
            id="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              // Enter adds the first match instead of submitting the sale.
              if (e.key === "Enter") {
                e.preventDefault();
                if (matches[0]) addProduct(matches[0].id);
              }
            }}
            placeholder="Type part of a product name"
            autoComplete="off"
          />
          {search.trim() !== "" && matches.length === 0 && (
            <p className="text-sm text-zinc-500">No matching product.</p>
          )}
          {matches.length > 0 && (
            <ul className="divide-y rounded-md border">
              {matches.map((p) => {
                const here = stockHere[p.id] ?? "0";
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => addProduct(p.id)}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <span>
                        {p.name} <span className="text-zinc-500">({p.unit})</span>
                      </span>
                      <span className="tabular-nums text-zinc-500">
                        Rs {formatPaisa(p.pricePaisa)} ·{" "}
                        <span className={isZeroQuantity(here) ? "text-red-600" : undefined}>
                          {formatQuantity(here)} in stock
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div>
          {cart.length === 0 ? (
            <p className="text-sm text-zinc-500">The cart is empty. Search for a product to add it.</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b text-zinc-500">
                <tr>
                  <th className="py-2 pr-3 font-medium">Product</th>
                  <th className="py-2 pr-3 text-right font-medium">Price</th>
                  <th className="py-2 pr-3 font-medium">Qty</th>
                  <th className="py-2 pr-3 text-right font-medium">Total</th>
                  <th className="py-2 font-medium">
                    <span className="sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pricedLines.map(({ line, product, valid }, i) => (
                  <tr key={line.productId} className="border-b align-top">
                    <td className="py-2 pr-3">
                      {product?.name ?? "Unknown product"}
                      {product && <span className="text-zinc-500"> ({product.unit})</span>}
                      <div className="text-xs text-zinc-500">
                        {formatQuantity(stockHere[line.productId] ?? "0")} in stock
                      </div>
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {product ? formatPaisa(product.pricePaisa) : "—"}
                    </td>
                    <td className="py-2 pr-3">
                      <Input
                        aria-label={`Quantity of ${product?.name ?? "product"}`}
                        inputMode="decimal"
                        value={line.quantity}
                        onChange={(e) => setQuantity(line.productId, e.target.value)}
                        aria-invalid={!valid}
                        className="w-24"
                      />
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {totals ? formatPaisa(totals.lineTotals[i]!) : "—"}
                    </td>
                    <td className="py-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => removeProduct(line.productId)}
                      >
                        Remove
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {fieldError("lines") && <p className="mt-2 text-sm text-red-600">{fieldError("lines")}</p>}
        </div>
      </div>

      <aside className="space-y-4 lg:border-l lg:pl-8">
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between">
            <dt className="text-zinc-500">Subtotal</dt>
            <dd className="tabular-nums">{totals ? formatPaisa(totals.subtotalPaisa) : "—"}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-zinc-500">Discount</dt>
            <dd className="tabular-nums">{totals ? `−${formatPaisa(totals.discountPaisa)}` : "—"}</dd>
          </div>
          <div className="flex justify-between text-lg font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">Rs {totals ? formatPaisa(totals.totalPaisa) : "—"}</dd>
          </div>
        </dl>

        {canDiscount && (
          <div className="space-y-2">
            <Label htmlFor="discount">Discount (Rs, optional)</Label>
            <Input
              id="discount"
              name="discount"
              inputMode="decimal"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
              placeholder="0"
            />
            {totals?.discountTooLarge && (
              <p className="text-sm text-red-600">The discount is more than the subtotal.</p>
            )}
            {fieldError("discount") && (
              <p className="text-sm text-red-600">{fieldError("discount")}</p>
            )}
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="cashReceived">Cash received (Rs)</Label>
          <Input
            id="cashReceived"
            name="cashReceived"
            inputMode="decimal"
            value={cash}
            onChange={(e) => setCash(e.target.value)}
            placeholder="0"
          />
          {totals?.cashShort && (
            <p className="text-sm text-red-600">The cash is less than the total.</p>
          )}
          {fieldError("cashReceived") && (
            <p className="text-sm text-red-600">{fieldError("cashReceived")}</p>
          )}
          {totals?.changePaisa != null && (
            <p className="text-sm font-medium">Change: Rs {formatPaisa(totals.changePaisa)}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="customerName">Customer name (optional)</Label>
          <Input
            id="customerName"
            name="customerName"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            maxLength={100}
          />
          {fieldError("customerName") && (
            <p className="text-sm text-red-600">{fieldError("customerName")}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="customerPhone">Customer phone (optional)</Label>
          <Input
            id="customerPhone"
            name="customerPhone"
            inputMode="tel"
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            maxLength={30}
          />
          {fieldError("customerPhone") && (
            <p className="text-sm text-red-600">{fieldError("customerPhone")}</p>
          )}
        </div>

        {state?.error && (
          <p role="alert" className="text-sm text-red-600">
            {state.error}
          </p>
        )}

        <Button type="submit" className="w-full" disabled={pending || !canSubmit}>
          {pending ? "Saving…" : "Complete sale"}
        </Button>
      </aside>
    </form>
  );
}
