import { describe, expect, it } from "vitest";
import { compactRupees, shortDayLabel } from "./format";
import { areaPath, barRects, donutArcs, linearScale, niceTicks } from "./scale";

describe("linearScale", () => {
  it("maps the ends and the middle", () => {
    const s = linearScale(0, 100, 200, 0);
    expect([s(0), s(50), s(100)]).toEqual([200, 100, 0]);
  });

  it("a zero-width domain maps everything to the start of the range", () => {
    expect(linearScale(0, 0, 150, 0)(42)).toBe(150);
  });
});

describe("niceTicks", () => {
  it("no data: one tick at 0 and a maximum of 0", () => {
    expect(niceTicks(0)).toEqual({ ticks: [0], niceMax: 0 });
    expect(niceTicks(-5)).toEqual({ ticks: [0], niceMax: 0 });
  });

  it("rounds up to a round maximum that covers the data", () => {
    const { ticks, niceMax } = niceTicks(137_000);
    expect(niceMax).toBeGreaterThanOrEqual(137_000);
    expect(ticks[0]).toBe(0);
    expect(ticks.at(-1)).toBe(niceMax);
    expect(niceMax).toBe(150_000);
  });

  it("uses whole numbers only, even for tiny maxima", () => {
    for (const max of [1, 2, 3, 7]) {
      const { ticks, niceMax } = niceTicks(max);
      expect(ticks.every(Number.isInteger)).toBe(true);
      expect(niceMax).toBeGreaterThanOrEqual(max);
    }
  });

  it("an exact maximum is kept, not pushed up a step", () => {
    expect(niceTicks(100).niceMax).toBe(100);
  });

  it("stays at a handful of ticks", () => {
    expect(niceTicks(987_654_321).ticks.length).toBeLessThanOrEqual(7);
  });
});

describe("areaPath", () => {
  const box = { width: 100, height: 50, max: 10 };

  it("no points: nothing to draw", () => {
    expect(areaPath([], box)).toEqual({ line: "", area: "", points: [] });
  });

  it("a single point sits in the middle", () => {
    const { points, line } = areaPath([5], box);
    expect(points).toEqual([{ x: 50, y: 25 }]);
    expect(line).toBe("M50 25");
  });

  it("spreads points over the full width, highest value at the top", () => {
    const { points, line, area } = areaPath([0, 10, 5], box);
    expect(points).toEqual([
      { x: 0, y: 50 },
      { x: 50, y: 0 },
      { x: 100, y: 25 },
    ]);
    expect(line).toBe("M0 50 L50 0 L100 25");
    expect(area).toBe("M0 50 L50 0 L100 25 L100 50 L0 50 Z");
  });

  it("all zeros draw a flat line on the baseline", () => {
    const { points } = areaPath([0, 0, 0], { width: 100, height: 50, max: 0 });
    expect(points.every((p) => p.y === 50)).toBe(true);
  });
});

describe("barRects", () => {
  it("no values: no bars", () => {
    expect(barRects([], { width: 100, height: 50, max: 10 })).toEqual([]);
  });

  it("scales heights to the maximum and centres each bar in its band", () => {
    const bars = barRects([10, 5, 0], { width: 90, height: 60, max: 10, gap: 0 });
    expect(bars.map((b) => b.height)).toEqual([60, 30, 0]);
    expect(bars.map((b) => b.x)).toEqual([0, 30, 60]);
    expect(bars[0].width).toBe(30);
    expect(bars.every((b) => b.y + b.height === 60)).toBe(true);
  });

  it("a gap narrows the bar and keeps it centred", () => {
    const [bar] = barRects([10], { width: 100, height: 40, max: 10, gap: 0.5 });
    expect(bar.width).toBe(50);
    expect(bar.x).toBe(25);
  });

  it("all zeros give flat bars, not NaN", () => {
    const bars = barRects([0, 0], { width: 100, height: 40, max: 0 });
    expect(bars.every((b) => b.height === 0 && Number.isFinite(b.y))).toBe(true);
  });
});

describe("donutArcs", () => {
  const ring = { radius: 50, inner: 30 };

  it("total of 0: every slice is empty", () => {
    expect(donutArcs([0, 0], ring)).toEqual([
      { path: "", fraction: 0 },
      { path: "", fraction: 0 },
    ]);
    expect(donutArcs([], ring)).toEqual([]);
  });

  it("fractions follow the values and a zero slice has no path", () => {
    const arcs = donutArcs([1, 0, 3], ring);
    expect(arcs.map((a) => a.fraction)).toEqual([0.25, 0, 0.75]);
    expect(arcs[1].path).toBe("");
    expect(arcs[0].path).not.toBe("");
  });

  it("the first slice starts at 12 o'clock", () => {
    const [arc] = donutArcs([1, 1], ring);
    expect(arc.path.startsWith("M0 -50 ")).toBe(true);
  });

  it("marks a slice over half the ring as a large arc", () => {
    const [big, small] = donutArcs([3, 1], ring);
    expect(big.path).toContain("A50 50 0 1 1");
    expect(small.path).toContain("A50 50 0 0 1");
  });

  it("one slice that is the whole ring is drawn without a degenerate arc", () => {
    const [arc] = donutArcs([7], ring);
    expect(arc.fraction).toBe(1);
    expect(arc.path).not.toContain("NaN");
    expect(arc.path.match(/A50 50/g)).toHaveLength(2);
  });

  it("ignores negative values", () => {
    expect(donutArcs([-4, 2], ring).map((a) => a.fraction)).toEqual([0, 1]);
  });
});

describe("compactRupees", () => {
  it.each([
    [0, "0"],
    [99_900, "999"],
    [100_000, "1k"],
    [150_000, "1.5k"],
    [25_000_000, "250k"],
    [100_000_000, "1M"],
    [300_000_000, "3M"],
  ])("%d paisa -> %s", (paisa, label) => {
    expect(compactRupees(paisa)).toBe(label);
  });
});

describe("shortDayLabel", () => {
  it("formats a date for the axis", () => {
    expect(shortDayLabel("2026-10-21")).toBe("21 Oct");
    expect(shortDayLabel("2026-01-05")).toBe("5 Jan");
  });
});
