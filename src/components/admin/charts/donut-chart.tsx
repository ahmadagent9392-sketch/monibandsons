import { donutArcs } from "@/lib/charts/scale";

// Tailwind only generates classes it can see written out, so the palette is spelled out.
const SLICE = [
  "fill-chart-1",
  "fill-chart-2",
  "fill-chart-3",
  "fill-chart-4",
  "fill-chart-5",
  "fill-chart-6",
  "fill-chart-7",
] as const;
const DOT = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5", "bg-chart-6", "bg-chart-7"] as const;

// Share of a whole, e.g. online orders by status (UI-01 D3). Server component. The
// legend next to the ring names every slice with its number, so a slice is never told
// apart by colour alone. `emptyText` shows when everything is 0.
export function DonutChart({
  items,
  summary,
  centerLabel,
  emptyText = "Nothing yet",
}: {
  items: readonly { label: string; value: number }[];
  summary: string;
  /** Small text under the total in the middle of the ring. */
  centerLabel: string;
  emptyText?: string;
}) {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const arcs = donutArcs(
    items.map((item) => item.value),
    { radius: 70, inner: 46 },
  );

  return (
    <figure className="flex flex-wrap items-center gap-x-8 gap-y-4">
      <svg viewBox="-80 -80 160 160" role="img" aria-label={summary} className="size-40 shrink-0">
        {total === 0 ? (
          <circle r={58} fill="none" strokeWidth={24} className="stroke-muted" />
        ) : (
          arcs.map(
            (arc, i) =>
              arc.path && (
                <path key={items[i].label} d={arc.path} fillRule="evenodd" className={SLICE[i % SLICE.length]}>
                  <title>{`${items[i].label}: ${items[i].value} (${Math.round(arc.fraction * 100)}%)`}</title>
                </path>
              ),
          )
        )}
        <text textAnchor="middle" y={4} className="fill-foreground text-[26px] font-semibold">
          {total}
        </text>
        <text textAnchor="middle" y={22} className="fill-muted-foreground text-[10px]">
          {centerLabel}
        </text>
      </svg>
      {total === 0 ? (
        <figcaption className="text-sm text-muted-foreground">{emptyText}</figcaption>
      ) : (
        <ul className="min-w-40 flex-1 space-y-1.5 text-sm">
          {items.map((item, i) => (
            <li key={item.label} className="flex items-center gap-2">
              <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${DOT[i % DOT.length]}`} />
              <span className="flex-1">{item.label}</span>
              <span className="font-medium tabular-nums">{item.value}</span>
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}
