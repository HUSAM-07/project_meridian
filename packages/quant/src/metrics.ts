/** Performance and forecast-quality metrics. See docs/learn/05-backtesting.md. */
import { mean, stdev } from "./stats.js";

/** Annualized Sharpe ratio: (mean excess return / stdev) * sqrt(periodsPerYear). */
export function sharpe(rets: readonly number[], riskFreePerPeriod = 0, periodsPerYear = 252): number {
  const ex = rets.map((r) => r - riskFreePerPeriod);
  return (mean(ex) / stdev(ex)) * Math.sqrt(periodsPerYear);
}

/** Sortino: like Sharpe but only penalizes downside deviation. */
export function sortino(rets: readonly number[], target = 0, periodsPerYear = 252): number {
  const downside = Math.sqrt(mean(rets.map((r) => Math.min(0, r - target) ** 2)));
  return ((mean(rets) - target) / downside) * Math.sqrt(periodsPerYear);
}

/** Maximum drawdown of an equity curve (as a positive fraction, e.g. 0.25 = -25%). */
export function maxDrawdown(equity: readonly number[]): number {
  let peak = -Infinity;
  let mdd = 0;
  for (const e of equity) {
    peak = Math.max(peak, e);
    mdd = Math.max(mdd, (peak - e) / peak);
  }
  return mdd;
}

/** Brier score for probability forecasts of binary outcomes: mean (p - o)^2. 0 is perfect; 0.25 = always saying 50%. */
export function brierScore(probs: readonly number[], outcomes: readonly (0 | 1)[]): number {
  return mean(probs.map((p, i) => (p - outcomes[i]!) ** 2));
}
