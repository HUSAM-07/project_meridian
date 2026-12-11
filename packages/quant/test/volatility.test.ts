import { describe, expect, it } from "vitest";
import { annualize, gbmBars, logReturns, mulberry32, parkinsonVariance, stdev } from "../src/index.js";

describe("volatility", () => {
  it("annualizes with sqrt(252)", () => {
    expect(annualize(0.01)).toBeCloseTo(0.01 * Math.sqrt(252), 12);
  });
  it("close-to-close and Parkinson both recover the true vol of a GBM", () => {
    const bars = gbmBars({ rng: mulberry32(11), days: 2000, annualVol: 0.2, stepsPerDay: 200 });
    const cc = annualize(stdev(logReturns(bars.map((b) => b.c))));
    const pk = annualize(Math.sqrt(parkinsonVariance(bars)));
    expect(cc).toBeGreaterThan(0.18);
    expect(cc).toBeLessThan(0.22);
    // Parkinson is biased slightly low with discrete sampling of the path (the true max/min are missed).
    expect(pk).toBeGreaterThan(0.17);
    expect(pk).toBeLessThan(0.21);
  });
});
