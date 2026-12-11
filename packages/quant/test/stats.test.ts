import { describe, expect, it } from "vitest";
import {
  binomialTestGreater, bootstrapCI, excessKurtosis, mean, mulberry32, normalCdf, pearson, quantile,
  ranks, skewness, spearman, stdev, studentTCdf, tTest, twoProportionZTest, variance,
} from "../src/index.js";

describe("descriptive stats", () => {
  const xs = [2, 4, 4, 4, 5, 5, 7, 9];
  it("mean / variance / stdev", () => {
    expect(mean(xs)).toBe(5);
    expect(variance(xs, 0)).toBe(4); // classic textbook example: population sd = 2
    expect(stdev(xs, 0)).toBe(2);
    expect(variance(xs)).toBeCloseTo(32 / 7, 12);
  });
  it("symmetric data has zero skew; normal-ish kurtosis near 0", () => {
    expect(skewness([1, 2, 3, 4, 5])).toBeCloseTo(0, 12);
    expect(excessKurtosis([1, 2, 3, 4, 5])).toBeCloseTo(-1.3, 12); // uniform-like: platykurtic
  });
  it("quantile type 7", () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile([1, 2, 3, 4], 0.25)).toBe(1.75);
  });
  it("ranks average ties", () => {
    expect(ranks([10, 20, 20, 30])).toEqual([1, 2.5, 2.5, 4]);
  });
  it("correlations", () => {
    expect(pearson([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 12);
    expect(pearson([1, 2, 3], [3, 2, 1])).toBeCloseTo(-1, 12);
    // monotonic but non-linear: Spearman = 1, Pearson < 1
    const x = [1, 2, 3, 4, 5];
    const y = x.map((v) => Math.exp(v));
    expect(spearman(x, y)).toBeCloseTo(1, 12);
    expect(pearson(x, y)).toBeLessThan(0.95);
  });
});

describe("distributions", () => {
  it("normal CDF", () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 7);
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 4);
    expect(normalCdf(-1.645)).toBeCloseTo(0.05, 3);
  });
  it("Student-t CDF matches table values", () => {
    expect(studentTCdf(0, 5)).toBeCloseTo(0.5, 10);
    expect(studentTCdf(2.571, 5)).toBeCloseTo(0.975, 3); // t_{0.975, 5}
    expect(studentTCdf(1.812, 10)).toBeCloseTo(0.95, 3); // t_{0.95, 10}
    expect(studentTCdf(1.96, 1e6)).toBeCloseTo(normalCdf(1.96), 4); // t -> normal as df -> inf
  });
});

describe("tests", () => {
  it("t-test", () => {
    const r = tTest([1, 2, 3, 4, 5], 0);
    expect(r.statistic).toBeCloseTo(3 / (Math.sqrt(2.5) / Math.sqrt(5)), 10);
    expect(r.pValue).toBeCloseTo(0.013236, 5); // scipy.stats.ttest_1samp([1..5], 0)
  });
  it("two-proportion z-test", () => {
    const r = twoProportionZTest(60, 100, 40, 100);
    expect(r.statistic).toBeCloseTo(0.2 / Math.sqrt(0.25 * 0.02), 10);
    expect(r.pValue).toBeLessThan(0.01);
  });
  it("exact binomial tail", () => {
    // P(X >= 9 | n = 10, p = 0.5) = 11/1024
    expect(binomialTestGreater(9, 10, 0.5).pValue).toBeCloseTo(11 / 1024, 10);
  });
  it("bootstrap CI covers the mean and is reproducible", () => {
    const rng = mulberry32(42);
    const xs = Array.from({ length: 200 }, () => rng());
    const a = bootstrapCI(xs, mean, { rng: mulberry32(1), iterations: 500 });
    const b = bootstrapCI(xs, mean, { rng: mulberry32(1), iterations: 500 });
    expect(a).toEqual(b);
    expect(a.lo).toBeLessThan(a.estimate);
    expect(a.hi).toBeGreaterThan(a.estimate);
  });
});
