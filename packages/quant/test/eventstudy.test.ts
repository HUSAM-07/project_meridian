import { describe, expect, it } from "vitest";
import { ar1Expectation, lastClosedIndex, logRetBetween, priceAt, realizedVolBetween, spearmanTest, surprise, type Bar } from "../src/index.js";

const M = 60_000;
const T0 = Date.UTC(2024, 11, 11, 13, 25);
// bars at 13:25, 13:26, 13:27, (gap) 13:29, 13:30 with closes 100, 101, 102, 104, 103
const bars: Bar[] = [
  [0, 100], [1, 101], [2, 102], [4, 104], [5, 103],
].map(([k, c]) => ({ t: T0 + k! * M, o: c!, h: c!, l: c!, c: c!, v: 1 }));

describe("price at an instant", () => {
  it("uses the last *completed* bar", () => {
    expect(lastClosedIndex(bars, T0 + 1 * M)).toBe(0); // 13:26 -> the 13:25 bar just closed
    expect(priceAt(bars, T0 + 1 * M)).toBe(100);
    expect(priceAt(bars, T0 + 5 * M)).toBe(104); // 13:30 -> 13:29 bar's close: the release minute is excluded
    expect(priceAt(bars, T0 + 6 * M)).toBe(103);
  });
  it("carries through gaps and rejects stale prices", () => {
    expect(priceAt(bars, T0 + 4 * M)).toBe(102); // no 13:28 bar
    expect(Number.isNaN(priceAt(bars, T0 + 30 * M, 10 * M))).toBe(true);
    expect(Number.isNaN(priceAt(bars, T0))).toBe(true); // nothing closed yet
  });
  it("log return and realized vol", () => {
    expect(logRetBetween(bars, T0 + 5 * M, T0 + 6 * M)).toBeCloseTo(Math.log(103 / 104), 12);
    const rv = realizedVolBetween(bars, T0 + 1 * M, T0 + 6 * M); // 100 -> 101 -> 102 -> 104 -> 103
    const expected = Math.sqrt(Math.log(1.01) ** 2 + Math.log(102 / 101) ** 2 + Math.log(104 / 102) ** 2 + Math.log(103 / 104) ** 2);
    expect(rv).toBeCloseTo(expected, 12);
  });
});

describe("AR(1) expectation", () => {
  it("is exact for a deterministic AR(1) and uses only the past", () => {
    const v = [1];
    for (let i = 1; i < 50; i++) v.push(0.5 + 0.8 * v[i - 1]!);
    const r = ar1Expectation(v, 45, 36)!;
    expect(r.expected).toBeCloseTo(v[45]!, 8);
    expect(ar1Expectation(v, 10, 36)).toBeNull();
    // changing the release value itself must not change its expectation
    const v2 = [...v];
    v2[45] = 999;
    expect(ar1Expectation(v2, 45, 36)!.expected).toBeCloseTo(r.expected, 12);
  });
  it("surprise and spearman test", () => {
    expect(surprise(0.4, 0.2, 0.1)).toBeCloseTo(2, 12);
    const s = spearmanTest([1, 2, 3, 4, 5, 6], [2, 1, 4, 3, 6, 5]);
    expect(s.rho).toBeCloseTo(0.8286, 3);
  });
});
