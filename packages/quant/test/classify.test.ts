import { describe, expect, it } from "vitest";
import { logisticRegression, mulberry32, normal, wilsonInterval } from "../src/index.js";

describe("logistic regression", () => {
  it("recovers known coefficients from simulated data", () => {
    const rng = mulberry32(7);
    const X: number[][] = [];
    const y: number[] = [];
    for (let i = 0; i < 20000; i++) {
      const x = normal(rng);
      X.push([x]);
      y.push(rng() < 1 / (1 + Math.exp(-(-0.5 + 1.5 * x))) ? 1 : 0);
    }
    const m = logisticRegression(X, y, 0);
    expect(m.weights[0]).toBeCloseTo(-0.5, 1);
    expect(m.weights[1]).toBeCloseTo(1.5, 1);
  });
  it("intercept-only model equals the base rate", () => {
    const y = [1, 1, 1, 0];
    const m = logisticRegression(y.map(() => []), y);
    expect(m.predict([])).toBeCloseTo(0.75, 8);
  });
  it("stays finite under perfect separation", () => {
    const m = logisticRegression([[-2], [-1], [1], [2]], [0, 0, 1, 1]);
    expect(Number.isFinite(m.weights[1]!)).toBe(true);
    expect(m.predict([3])).toBeGreaterThan(0.9);
  });
});

describe("Wilson interval", () => {
  it("matches the textbook value for 81/100", () => {
    const [lo, hi] = wilsonInterval(81, 100);
    expect(lo).toBeCloseTo(0.7222, 3);
    expect(hi).toBeCloseTo(0.8749, 3);
  });
});
