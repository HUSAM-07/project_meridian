import { describe, expect, it } from "vitest";
import { DECAY_BUCKETS, controlMeasures, eventMeasures, type Bar } from "../src/index.js";

const M = 60_000;
const T = Date.UTC(2027, 0, 8, 13, 30); // 08:30 ET

/** Flat 100 until the release minute, then 101 (one 1% jump inside the 08:30 bar). */
function jumpBars(from: number, to: number, jumpAt: number): Bar[] {
  const out: Bar[] = [];
  for (let t = from; t < to; t += M) {
    const p = t >= jumpAt ? 101 : 100;
    out.push({ t, o: p, h: p, l: p, c: p, v: 1 });
  }
  return out;
}

describe("eventMeasures", () => {
  const bars = jumpBars(T - 60 * M, T + 40 * M, T);
  const m = eventMeasures(bars, T, T + 450 * M, null);

  it("measures the jump from the last pre-release close", () => {
    expect(m.r1m).toBeCloseTo(Math.log(1.01) * 1e4, 6);
    expect(m.r5m).toBeCloseTo(m.r1m, 9);
    expect(m.pre).toBe(0);
  });

  it("returns NaN for windows the bars do not reach yet", () => {
    expect(Number.isNaN(m.rClose)).toBe(true);
    expect(Number.isNaN(m.rNext)).toBe(true);
    expect(m.decay).toHaveLength(DECAY_BUCKETS);
    expect(Number.isNaN(m.decay[DECAY_BUCKETS - 1]!)).toBe(true);
  });

  it("puts all the volatility in the first bucket", () => {
    expect(m.decay[0]).toBeGreaterThan(0);
    expect(m.decay[1]).toBe(0);
    expect(m.rvPre).toBe(0);
  });
});

describe("controlMeasures", () => {
  it("averages the same clock window across control days", () => {
    const day = 86_400_000;
    const c1 = T - day, c2 = T - 2 * day;
    const bars = [...jumpBars(c2 - 40 * M, c2 + 40 * M, c2), ...jumpBars(c1 - 40 * M, c1 + 40 * M, Infinity)];
    const one = eventMeasures(bars, c2, c2, null).rv30;
    const ctrl = controlMeasures(bars, [c1, c2]);
    expect(ctrl.rv30Ctrl).toBeCloseTo(one / 2, 9); // one jumpy day, one flat day
    expect(ctrl.rvPreCtrl).toBe(0);
  });
});
