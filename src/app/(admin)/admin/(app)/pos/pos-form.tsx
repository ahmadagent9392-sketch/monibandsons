"use client";

import { useActionState, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatPaisa, parseRupeesToPaisa } from "@/lib/money";
import { formatQuantity, isZeroQuantity, parseQuantity } from "@/lib/quantity";
import type { SaleFormState } from "@/lib/sales/schema";
import { computeTotals } from "@/lib/sales/totals";
import { DataTable } from "@/components/admin/data-table";
import { EmptyState } from "@/components/admin/empty-state";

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
    <form action={formAction} className="grid gap-6 lg:grid-cols-[1fr_22rem] lg:items-start">
      <input type="hidden" name="branchId" value={branchId} />
      {cart.map((l) => (
        <span key={l.productId} hidden>
          <input type="hidden" name="productId" value={l.productId} />
          <input type="hidden" name="quantity" value={l.quantity} />
        </span>
      ))}

      <div className="space-y-6 rounded-2xl border bg-card p-5 shadow-xs">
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
            <p className="text-sm text-destructive">{fieldError("branchId")}</p>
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
            <p className="text-sm text-muted-foreground">No matching product.</p>
          )}
          {matches.length > 0 && (
            <ul className="divide-y overflow-hidden rounded-xl border">
              {matches.map((p) => {
                const here = stockHere[p.id] ?? "0";
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => addProduct(p.id)}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
                    >
                      <span>
                        {p.name} <span className="text-muted-foreground">({p.unit})</span>
                      </span>
                      <span className="tabular-nums text-muted-foreground">
                        Rs {formatPaisa(p.pricePaisa)} ·{" "}
                        <span className={isZeroQuantity(here) ? "text-destructive" : undefined}>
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
            <EmptyState title="The cart is empty." description="Search for a product to add it." />
          ) : (
            <DataTable>
              <table>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th className="text-right">Price</th>
                    <th>Qty</th>
                    <th className="text-right">Total</th>
                    <th>
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pricedLines.map(({ line, product, valid }, i) => (
                    <tr key={line.productId} className="align-top">
                      <td>
                        {product?.name ?? "Unknown product"}
                        {product && <span className="text-muted-foreground"> ({product.unit})</span>}
                        <div className="text-xs text-muted-foreground">
                          {formatQuantity(stockHere[line.productId] ?? "0")} in stock
                        </div>
                      </td>
                      <td className="text-right tabular-nums">
                        {product ? formatPaisa(product.pricePaisa) : "—"}
                      </td>
                      <td>
                        <Input
                          aria-label={`Quantity of ${product?.name ?? "product"}`}
                          inputMode="decimal"
                          value={line.quantity}
                          onChange={(e) => setQuantity(line.productId, e.target.value)}
                          aria-invalid={!valid}
                          className="w-24"
                        />
                      </td>
                      <td className="text-right tabular-nums">
                        {totals ? formatPaisa(totals.lineTotals[i]!) : "—"}
                      </td>
                      <td>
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
            </DataTable>
          )}
          {fieldError("lines") && <p className="mt-2 text-sm text-destructive">{fieldError("lines")}</p>}
        </div>
      </div>

      <aside className="space-y-4 rounded-2xl border bg-card p-5 shadow-xs lg:sticky lg:top-6">
        <dl className="space-y-2 rounded-xl bg-muted/60 p-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Subtotal</dt>
            <dd className="tabular-nums">{totals ? formatPaisa(totals.subtotalPaisa) : "—"}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Discount</dt>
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
              <p className="text-sm text-destructive">The discount is more than the subtotal.</p>
            )}
            {fieldError("discount") && (
              <p className="text-sm text-destructive">{fieldError("discount")}</p>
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
            <p className="text-sm text-destructive">The cash is less than the total.</p>
          )}
          {fieldError("cashReceived") && (
            <p className="text-sm text-destructive">{fieldError("cashReceived")}</p>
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
            <p className="text-sm text-destructive">{fieldError("customerName")}</p>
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
            <p className="text-sm text-destructive">{fieldError("customerPhone")}</p>
          )}
        </div>

        {state?.error && (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        )}

        <Button type="submit" size="lg" className="h-10 w-full text-base" disabled={pending || !canSubmit}>
          {pending ? "Saving…" : "Complete sale"}
        </Button>
      </aside>
    </form>
  );
}
