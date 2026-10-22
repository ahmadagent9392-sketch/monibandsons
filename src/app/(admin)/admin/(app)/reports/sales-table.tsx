import { formatPaisa } from "@/lib/money";
import { sumPeriods, type PeriodSales } from "@/lib/reports/sales";
import { DataTable } from "@/components/admin/data-table";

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
    <DataTable>
      <table>
        <thead>
          <tr>
            <th>{heading}</th>
            <th className="text-right">Invoices</th>
            <th className="text-right">Subtotal (Rs)</th>
            <th className="text-right">Discount (Rs)</th>
            <th className="text-right">Sales (Rs)</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.period}>
              <td className="whitespace-nowrap">{label(line.period)}</td>
              <td className="text-right tabular-nums">{line.invoiceCount}</td>
              <td className="text-right tabular-nums">{formatPaisa(line.subtotalPaisa)}</td>
              <td className="text-right tabular-nums">{formatPaisa(line.discountPaisa)}</td>
              <td className="text-right tabular-nums">{formatPaisa(line.totalPaisa)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <td>Total</td>
            <td className="text-right tabular-nums">{totals.invoiceCount}</td>
            <td className="text-right tabular-nums">{formatPaisa(totals.subtotalPaisa)}</td>
            <td className="text-right tabular-nums">{formatPaisa(totals.discountPaisa)}</td>
            <td className="text-right tabular-nums">{formatPaisa(totals.totalPaisa)}</td>
          </tr>
        </tfoot>
      </table>
    </DataTable>
  );
}
