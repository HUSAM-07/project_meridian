import { describe, expect, it } from "vitest";
import { detectLevels, evaluateLevels, findPivots, summarize, volumeProfile, type Bar } from "../src/index.js";

const bar = (i: number, h: number, l: number, c = (h + l) / 2, v = 100): Bar => ({ t: i, o: c, h, l, c, v });

describe("pivots", () => {
  // highs: a single peak at index 5
  const highs = [10, 11, 12, 13, 14, 20, 14, 13, 12, 11, 10];
  const bars = highs.map((h, i) => bar(i, h, h - 1));
  it("finds the peak once it is confirmed", () => {
    const p = findPivots(bars, 0, 10, 3).filter((x) => x.kind === "high");
    expect(p.map((x) => x.index)).toEqual([5]);
  });
  it("does not report a pivot before `w` bars have printed to its right (no look-ahead)", () => {
    expect(findPivots(bars, 0, 7, 3).filter((x) => x.kind === "high")).toEqual([]);
    expect(findPivots(bars, 0, 8, 3).filter((x) => x.kind === "high")).toHaveLength(1);
  });
});

describe("detectLevels", () => {
  // Oscillate between ~100 (support) and ~110 (resistance), three times each.
  const path = [105, 108, 110, 108, 105, 102, 100, 102, 105, 108, 110.2, 108, 105, 102, 100.1, 102, 105, 108, 109.9, 108, 105, 102, 99.9, 102, 105, 106];
  const bars = path.map((c, i) => bar(i, c + 0.3, c - 0.3, c));
  it("clusters repeated touches into a support and a resistance", () => {
    const lv = detectLevels(bars, bars.length - 1, 1, {
      lookback: 100, pivotWindow: 2, minProminenceATR: 2, clusterATR: 1, kdeBandwidthATR: 1, halfLifeBars: 50, maxLevels: 5,
    });
    const sup = lv.find((l) => l.kind === "support")!;
    const res = lv.find((l) => l.kind === "resistance")!;
    expect(sup.price).toBeGreaterThan(99);
    expect(sup.price).toBeLessThan(100.5);
    expect(sup.touches).toBe(3);
    expect(res.price).toBeGreaterThan(109.5);
    expect(res.price).toBeLessThan(111);
  });
});

describe("volume profile", () => {
  it("finds the point of control", () => {
    const bars = [bar(0, 101, 99, 100, 10), bar(1, 101, 99, 100, 50), bar(2, 106, 104, 105, 5)];
    expect(volumeProfile(bars, 1).poc).toBe(100.5);
  });
});

describe("evaluateLevels", () => {
  it("labels a bounce and a break", () => {
    // ATR = 1 everywhere. Support at 100: first approach bounces, second breaks.
    const closes = [103, 102, 100.2, 101.5, 103, 102, 100.2, 99.0, 98];
    const bars = closes.map((c, i) => bar(i, c + 0.1, c - 0.1, c));
    const atrs = closes.map(() => 1);
    const ev = evaluateLevels(bars, atrs, () => [100], { warmup: 0, refitEvery: 4, horizon: 5, touchATR: 0.25, bounceATR: 1, breakATR: 0.5 });
    expect(ev.map((e) => e.outcome)).toEqual(["bounce", "break"]);
    expect(summarize(ev).bounceRate).toBe(0.5);
  });
});
