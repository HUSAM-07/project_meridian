/**
 * Event-study building blocks. See docs/learn/04-event-studies.md.
 *
 * Bar convention: a 1-minute bar with start time t closes at t + 60s, so the price "at" instant T
 * is the close of the last bar with t + 60s <= T. Minutes with no trades have no bar; staleness
 * is bounded by `maxStaleMs`.
 */
import type { Bar } from "./types.js";
import { ols } from "./regression.js";
import { spearman, studentTCdf } from "./stats.js";

const MIN = 60_000;

/** Index of the last bar whose close time (t + 1 min) is at or before ts, or -1. Bars must be sorted by t. */
export function lastClosedIndex(bars: readonly Bar[], ts: number): number {
  let lo = 0;
  let hi = bars.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid]!.t + MIN <= ts) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

/** Price at instant ts (close of the last completed bar), or NaN if none within maxStaleMs. */
export function priceAt(bars: readonly Bar[], ts: number, maxStaleMs = 10 * MIN): number {
  const i = lastClosedIndex(bars, ts);
  if (i < 0 || ts - (bars[i]!.t + MIN) > maxStaleMs) return NaN;
  return bars[i]!.c;
}

/** Log return between two instants. */
export function logRetBetween(bars: readonly Bar[], from: number, to: number, maxStaleMs?: number): number {
  return Math.log(priceAt(bars, to, maxStaleMs) / priceAt(bars, from, maxStaleMs));
}

/**
 * Realized volatility over [from, to): sqrt(sum of squared log returns between consecutive
 * bar closes), starting from the price at `from`. Not annualized: it is the window's own vol.
 */
export function realizedVolBetween(bars: readonly Bar[], from: number, to: number): number {
  let prev = priceAt(bars, from);
  if (!Number.isFinite(prev)) return NaN;
  let ss = 0;
  for (let i = lastClosedIndex(bars, from) + 1; i < bars.length && bars[i]!.t + MIN <= to; i++) {
    const c = bars[i]!.c;
    ss += Math.log(c / prev) ** 2;
    prev = c;
  }
  return Math.sqrt(ss);
}

/**
 * Real-time AR(1) expectation for release i, fitted by OLS on the `window` releases before it:
 *   x_t = a + b x_{t-1} + e_t,   E[x_i] = a + b x_{i-1},   sigma = residual std. error.
 * Only values with index < i are used, so nothing from the release itself leaks in.
 */
export function ar1Expectation(values: readonly number[], i: number, window = 36): { expected: number; sigma: number } | null {
  if (i - window - 1 < 0) return null;
  const y = values.slice(i - window, i);
  const x = values.slice(i - window - 1, i - 1).map((v) => [v]);
  const r = ols(x, y);
  const sigma = Math.sqrt(r.residuals.reduce((s, e) => s + e * e, 0) / r.df);
  return { expected: r.beta[0]! + r.beta[1]! * values[i - 1]!, sigma };
}

/** Standardized surprise S = (actual - expected) / sigma. */
export const surprise = (actual: number, expected: number, sigma: number): number => (actual - expected) / sigma;

export const winsorize = (x: number, limit: number): number => Math.max(-limit, Math.min(limit, x));

/** Spearman rank correlation with a two-sided p-value from the t approximation t = rho sqrt((n-2)/(1-rho^2)). */
export function spearmanTest(xs: readonly number[], ys: readonly number[]): { rho: number; p: number; n: number } {
  const n = xs.length;
  const rho = spearman(xs, ys);
  const t = rho * Math.sqrt((n - 2) / Math.max(1e-12, 1 - rho * rho));
  return { rho, p: 2 * (1 - studentTCdf(Math.abs(t), n - 2)), n };
}
