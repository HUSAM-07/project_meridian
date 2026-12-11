/**
 * Returns. See docs/learn/01-returns-and-volatility.md.
 *
 * simple:  R_t = P_t / P_{t-1} - 1      (adds across assets in a portfolio)
 * log:     r_t = ln(P_t / P_{t-1})      (adds across time: r_{1..n} = sum r_t)
 */
export function simpleReturns(prices: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < prices.length; i++) out.push(prices[i]! / prices[i - 1]! - 1);
  return out;
}

export function logReturns(prices: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < prices.length; i++) out.push(Math.log(prices[i]! / prices[i - 1]!));
  return out;
}

/** Converts a log return back to a simple return: R = e^r - 1. */
export const logToSimple = (r: number): number => Math.expm1(r);
