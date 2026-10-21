import { barRects, linearScale, niceTicks } from "@/lib/charts/scale";

const H = 240;
const M = { top: 12, right: 12, bottom: 32, left: 48 };
const PLOT_H = H - M.top - M.bottom;
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

// Compare a few things side by side, e.g. today's sales per shop (UI-01 D3). Server
// component, plain SVG. Long names are cut on the axis and written in full in the
// hover text and the table.
export function BarChart({
  items,
  summary,
  format,
  axisFormat,
  width = 560,
}: {
  /** Drawing width: use about 320 in a narrow column so the text stays readable. */
  width?: number;
  items: readonly { label: string; value: number }[];
  summary: string;
  format: (value: number) => string;
  axisFormat: (value: number) => string;
}) {
  const W = width;
  const PLOT_W = W - M.left - M.right;
  const values = items.map((item) => item.value);
  const { ticks, niceMax } = niceTicks(Math.max(0, ...values));
  const bars = barRects(values, { width: PLOT_W, height: PLOT_H, max: niceMax, gap: 0.4 });
  const y = linearScale(0, niceMax, PLOT_H, 0);

  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary} className="h-auto max-h-72 w-full overflow-visible">
        <g transform={`translate(${M.left} ${M.top})`}>
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={0} x2={PLOT_W} y1={y(tick)} y2={y(tick)} className="stroke-border" strokeWidth={1} />
              <text x={-8} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[13px]">
                {axisFormat(tick)}
              </text>
            </g>
          ))}
          {bars.map((bar, i) => (
            <g key={items[i].label}>
              <rect x={bar.x} y={bar.y} width={bar.width} height={bar.height} rx={3} className="fill-chart-1">
                <title>{`${items[i].label}: ${format(items[i].value)}`}</title>
              </rect>
              <text
                x={bar.x + bar.width / 2}
                y={PLOT_H + 18}
                textAnchor="middle"
                className="fill-muted-foreground text-[13px]"
              >
                {clip(items[i].label, width < 400 ? 9 : 12)}
              </text>
            </g>
          ))}
        </g>
      </svg>
      <div className="sr-only">
      <table>
        <caption>{summary}</caption>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Value</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.label}>
              <th scope="row">{item.label}</th>
              <td>{format(item.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </figure>
  );
}
