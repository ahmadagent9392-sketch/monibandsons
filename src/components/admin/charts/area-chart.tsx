import { shortDayLabel } from "@/lib/charts/format";
import { areaPath, linearScale, niceTicks } from "@/lib/charts/scale";

const W = 560;
const H = 240;
const M = { top: 12, right: 28, bottom: 30, left: 52 };
const PLOT_W = W - M.left - M.right;
const PLOT_H = H - M.top - M.bottom;

// Trend over time, e.g. sales per day (UI-01 D3). A server component: it draws an SVG
// from numbers and ships no JavaScript. Values are integers; `format` writes them in
// full for the hover text and the table, `axisFormat` writes them short on the axis.
// `labels` are dates ("2026-10-21") shown as "21 Oct" under the line.
export function AreaChart({
  values,
  labels,
  summary,
  format,
  axisFormat,
}: {
  values: readonly number[];
  labels: readonly string[];
  /** One sentence for screen readers: what the chart shows and its headline. */
  summary: string;
  format: (value: number) => string;
  axisFormat: (value: number) => string;
}) {
  const { ticks, niceMax } = niceTicks(Math.max(0, ...values));
  const { line, area, points } = areaPath(values, { width: PLOT_W, height: PLOT_H, max: niceMax });
  const y = linearScale(0, niceMax, PLOT_H, 0);
  const every = Math.max(1, Math.ceil(values.length / 6));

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
          {area && <path d={area} className="fill-chart-1/15" />}
          {line && (
            <path d={line} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="stroke-chart-1" />
          )}
          {points.map((p, i) => (
            <g key={labels[i] ?? i}>
              <circle cx={p.x} cy={p.y} r={2.5} className="fill-chart-1" />
              <circle cx={p.x} cy={p.y} r={8} fill="transparent">
                <title>{`${shortDayLabel(labels[i] ?? "")}: ${format(values[i])}`}</title>
              </circle>
              {i % every === 0 && (
                <text x={p.x} y={PLOT_H + 20} textAnchor="middle" className="fill-muted-foreground text-[13px]">
                  {shortDayLabel(labels[i] ?? "")}
                </text>
              )}
            </g>
          ))}
        </g>
      </svg>
      <div className="sr-only">
      <table>
        <caption>{summary}</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Value</th>
          </tr>
        </thead>
        <tbody>
          {values.map((v, i) => (
            <tr key={labels[i] ?? i}>
              <th scope="row">{labels[i]}</th>
              <td>{format(v)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </figure>
  );
}
