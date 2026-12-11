import { describe, expect, it } from "vitest";
import { mulberry32, normal, ols, pearson, stdev } from "../src/index.js";

describe("OLS", () => {
  it("recovers an exact line", () => {
    const x = [1, 2, 3, 4, 5];
    const r = ols(x.map((v) => [v]), x.map((v) => 2 + 3 * v));
    expect(r.beta[0]).toBeCloseTo(2, 10);
    expect(r.beta[1]).toBeCloseTo(3, 10);
    expect(r.r2).toBeCloseTo(1, 10);
  });
  it("simple-regression slope = rho * sd_y / sd_x", () => {
    const rng = mulberry32(7);
    const x = Array.from({ length: 500 }, () => normal(rng));
    const y = x.map((v) => 0.5 * v + normal(rng));
    const r = ols(x.map((v) => [v]), y);
    expect(r.beta[1]).toBeCloseTo((pearson(x, y) * stdev(y)) / stdev(x), 10);
    expect(r.p[1]).toBeLessThan(1e-6);
  });
  it("multiple regression", () => {
    const rng = mulberry32(3);
    const X = Array.from({ length: 1000 }, () => [normal(rng), normal(rng)]);
    const y = X.map(([a, b]) => 1 + 2 * a! - 1 * b! + 0.01 * normal(rng));
    const r = ols(X, y);
    expect(r.beta[0]).toBeCloseTo(1, 2);
    expect(r.beta[1]).toBeCloseTo(2, 2);
    expect(r.beta[2]).toBeCloseTo(-1, 2);
  });
});
