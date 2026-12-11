/**
 * Volatility estimators. See docs/learn/01-returns-and-volatility.md.
 * All functions take *per-period* inputs; use annualize() to scale.
 */
import type { Bar } from "./types.js";
import { stdev } from "./stats.js";

export const TRADING_DAYS = 252;

/** Scale a per-period volatility to annual: sigma_annual = sigma * sqrt(periodsPerYear). Variance adds over time; stdev grows with sqrt(time). */
export const annualize = (sigma: number, periodsPerYear = TRADING_DAYS): number => sigma * Math.sqrt(periodsPerYear);

/** Realized volatility over a window: RV = sqrt(sum r_i^2). Assumes mean return ~ 0, which holds at short horizons. */
export function realizedVol(logRets: readonly number[]): number {
  let s = 0;
  for (const r of logRets) s += r * r;
  return Math.sqrt(s);
}

/** Classic close-to-close volatility: sample standard deviation of log returns. */
export const closeToCloseVol = (logRets: readonly number[]): number => stdev(logRets);

/**
 * EWMA (RiskMetrics) variance: sigma^2_t = lambda sigma^2_{t-1} + (1 - lambda) r^2_{t-1}.
 * Recent shocks weigh more; lambda = 0.94 is RiskMetrics' daily choice.
 * Returns the variance *forecast* for each step (out[i] is known before r[i] is seen).
 */
export function ewmaVariance(logRets: readonly number[], lambda = 0.94, seedWindow = 20): number[] {
  const out: number[] = new Array(logRets.length).fill(NaN);
  if (logRets.length <= seedWindow) return out;
  let v = 0;
  for (let i = 0; i < seedWindow; i++) v += logRets[i]! ** 2;
  v /= seedWindow;
  for (let i = seedWindow; i < logRets.length; i++) {
    out[i] = v;
    v = lambda * v + (1 - lambda) * logRets[i]! ** 2;
  }
  return out;
}

/**
 * Parkinson (1980) range-based variance per bar:
 *   sigma^2 = (1 / (4 ln 2)) * (ln(H/L))^2
 * It uses the whole intrabar range, so it is about 5x more efficient than close-to-close
 * for the same number of bars, but it ignores overnight gaps.
 * Returns the mean per-bar variance over `bars`.
 */
export function parkinsonVariance(bars: readonly Bar[]): number {
  let s = 0;
  for (const b of bars) s += Math.log(b.h / b.l) ** 2;
  return s / (4 * Math.LN2 * bars.length);
}
