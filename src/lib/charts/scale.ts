// Geometry for the dashboard charts (UI-01 D3). Pure, no I/O, no React: the chart
// components only draw what these functions return. Values arrive as integer paisa
// (or plain counts) and stay integers; floats appear only as pixel positions.

/** Round a pixel position for the SVG text, so paths stay short and tests stable. */
const px = (n: number) => Math.round(n * 100) / 100;

/** Maps a value in [d0, d1] to [r0, r1]. A zero-width domain maps everything to r0. */
export function linearScale(d0: number, d1: number, r0: number, r1: number): (value: number) => number {
  if (d1 === d0) return () => r0;
  return (value) => r0 + ((value - d0) / (d1 - d0)) * (r1 - r0);
}

/**
 * Axis ticks from 0 up to a round maximum that covers `max`: whole numbers only, at
 * most about `count` steps. Nothing to draw (max <= 0) gives a single tick at 0 and a
 * `niceMax` of 0, which the scale then maps to the baseline.
 */
export function niceTicks(max: number, count = 4): { ticks: number[]; niceMax: number } {
  if (!(max > 0)) return { ticks: [0], niceMax: 0 };
  const rawStep = max / count;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  const nice = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  const step = Math.max(1, Math.round(nice * magnitude));
  const steps = Math.ceil(max / step);
  return { ticks: Array.from({ length: steps + 1 }, (_, i) => i * step), niceMax: steps * step };
}

export type Point = { x: number; y: number };

/**
 * Line and area for a series drawn in a `width` x `height` box, y grows downward.
 * Points are spread evenly across the width; a single point sits in the middle.
 * `max` is the value at the top (use niceMax); with no data the strings are empty.
 */
export function areaPath(
  values: readonly number[],
  { width, height, max }: { width: number; height: number; max: number },
): { line: string; area: string; points: Point[] } {
  const n = values.length;
  if (n === 0) return { line: "", area: "", points: [] };
  const y = linearScale(0, max, height, 0);
  const points = values.map((v, i) => ({ x: px(n === 1 ? width / 2 : (i / (n - 1)) * width), y: px(y(v)) }));
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x} ${p.y}`).join(" ");
  const first = points[0];
  const last = points[n - 1];
  return { line, area: `${line} L${last.x} ${height} L${first.x} ${height} Z`, points };
}

export type Bar = { x: number; y: number; width: number; height: number };

/** One bar per value, left to right, each in its own band; `gap` (0 to 1) is the share of the band left empty. */
export function barRects(
  values: readonly number[],
  { width, height, max, gap = 0.3 }: { width: number; height: number; max: number; gap?: number },
): Bar[] {
  const n = values.length;
  if (n === 0) return [];
  const band = width / n;
  const barWidth = band * (1 - gap);
  const y = linearScale(0, max, height, 0);
  return values.map((v, i) => {
    const top = y(Math.max(0, v));
    return { x: px(i * band + (band - barWidth) / 2), y: px(top), width: px(barWidth), height: px(height - top) };
  });
}

export type Arc = { path: string; fraction: number };

const point = (radius: number, angle: number) => `${px(radius * Math.cos(angle))} ${px(radius * Math.sin(angle))}`;

/**
 * Donut slices around (0, 0), starting at 12 o'clock and going clockwise. One entry per
 * value, in the same order; a zero value gets an empty path, and with a total of 0 every
 * path is empty. A slice that is the whole ring is drawn as two half turns.
 */
export function donutArcs(values: readonly number[], { radius, inner }: { radius: number; inner: number }): Arc[] {
  const total = values.reduce((sum, v) => sum + Math.max(0, v), 0);
  let start = -Math.PI / 2;
  return values.map((raw) => {
    const value = Math.max(0, raw);
    if (total === 0 || value === 0) return { path: "", fraction: 0 };
    const fraction = value / total;
    const sweep = fraction * 2 * Math.PI;
    const end = start + Math.min(sweep, 2 * Math.PI - 0.0001);
    const large = sweep > Math.PI ? 1 : 0;
    const path =
      fraction >= 0.9999
        ? `M${point(radius, start)} A${radius} ${radius} 0 1 1 ${point(radius, start + Math.PI)} A${radius} ${radius} 0 1 1 ${point(radius, start)} ` +
          `M${point(inner, start)} A${inner} ${inner} 0 1 0 ${point(inner, start + Math.PI)} A${inner} ${inner} 0 1 0 ${point(inner, start)} Z`
        : `M${point(radius, start)} A${radius} ${radius} 0 ${large} 1 ${point(radius, end)} L${point(inner, end)} A${inner} ${inner} 0 ${large} 0 ${point(inner, start)} Z`;
    start += sweep;
    return { path, fraction };
  });
}
