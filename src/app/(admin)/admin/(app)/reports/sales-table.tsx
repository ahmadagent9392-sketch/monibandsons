import { formatPaisa } from "@/lib/money";
import { sumPeriods, type PeriodSales } from "@/lib/reports/sales";

// One line per day or month, with the totals row underneath. The figures are
// already computed by sales_summary; nothing is recalculated here except the sum.
export function SalesTable({
  heading,
  lines,
  label,
}: {
  /** Title of the first column ("Day" or "Month"). */
  heading: string;
  lines: readonly PeriodSales[];
  label: (period: string) => string;
}) {
  const totals = sumPeriods(lines);
  return (
    <table className="w-full text-left text-sm">
      <thead className="border-b text-zinc-500 print:text-black">
        <tr>
          <th className="py-2 pr-4 font-medium">{heading}</th>
          <th className="py-2 pr-4 text-right font-medium">Invoices</th>
          <th className="py-2 pr-4 text-right font-medium">Subtotal (Rs)</th>
          <th className="py-2 pr-4 text-right font-medium">Discount (Rs)</th>
          <th className="py-2 text-right font-medium">Sales (Rs)</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => (
          <tr key={line.period} className="border-b">
            <td className="py-2 pr-4 whitespace-nowrap">{label(line.period)}</td>
            <td className="py-2 pr-4 text-right tabular-nums">{line.invoiceCount}</td>
            <td className="py-2 pr-4 text-right tabular-nums">{formatPaisa(line.subtotalPaisa)}</td>
            <td className="py-2 pr-4 text-right tabular-nums">{formatPaisa(line.discountPaisa)}</td>
            <td className="py-2 text-right tabular-nums">{formatPaisa(line.totalPaisa)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="font-semibold">
          <td className="py-2 pr-4">Total</td>
          <td className="py-2 pr-4 text-right tabular-nums">{totals.invoiceCount}</td>
          <td className="py-2 pr-4 text-right tabular-nums">{formatPaisa(totals.subtotalPaisa)}</td>
          <td className="py-2 pr-4 text-right tabular-nums">{formatPaisa(totals.discountPaisa)}</td>
          <td className="py-2 text-right tabular-nums">{formatPaisa(totals.totalPaisa)}</td>
        </tr>
      </tfoot>
    </table>
  );
}
