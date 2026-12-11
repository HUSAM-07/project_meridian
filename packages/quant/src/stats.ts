/**
 * Descriptive statistics, distributions and hypothesis tests, written from
 * scratch so each formula can be read next to its derivation in docs/learn.
 */
import type { Rng } from "./rng.js";

export function sum(xs: readonly number[]): number {
  let s = 0;
  for (const x of xs) s += x;
  return s;
}

export function mean(xs: readonly number[]): number {
  if (xs.length === 0) return NaN;
  return sum(xs) / xs.length;
}

/** Variance with `ddof` degrees of freedom removed (1 = sample, 0 = population). */
export function variance(xs: readonly number[], ddof = 1): number {
  const n = xs.length;
  if (n - ddof <= 0) return NaN;
  const m = mean(xs);
  let ss = 0;
  for (const x of xs) ss += (x - m) ** 2;
  return ss / (n - ddof);
}

export function stdev(xs: readonly number[], ddof = 1): number {
  return Math.sqrt(variance(xs, ddof));
}

/** Skewness g1 = m3 / m2^1.5 (population moments). Negative = longer left tail. */
export function skewness(xs: readonly number[]): number {
  const m = mean(xs);
  let m2 = 0;
  let m3 = 0;
  for (const x of xs) {
    const d = x - m;
    m2 += d * d;
    m3 += d * d * d;
  }
  m2 /= xs.length;
  m3 /= xs.length;
  return m3 / m2 ** 1.5;
}

/** Excess kurtosis g2 = m4 / m2^2 - 3. A normal distribution has 0; equity returns are typically > 3. */
export function excessKurtosis(xs: readonly number[]): number {
  const m = mean(xs);
  let m2 = 0;
  let m4 = 0;
  for (const x of xs) {
    const d2 = (x - m) ** 2;
    m2 += d2;
    m4 += d2 * d2;
  }
  m2 /= xs.length;
  m4 /= xs.length;
  return m4 / (m2 * m2) - 3;
}

/** Quantile with linear interpolation between order statistics (R type 7 / numpy default). */
export function quantile(xs: readonly number[], q: number): number {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo]! + (s[hi]! - s[lo]!) * (pos - lo);
}

/** Ranks starting at 1; ties get the average of the ranks they span. */
export function ranks(xs: readonly number[]): number[] {
  const idx = xs.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
  const r = new Array<number>(xs.length);
  let i = 0;
  while (i < idx.length) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1]![0] === idx[i]![0]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) r[idx[k]![1]] = avg;
    i = j + 1;
  }
  return r;
}

/** Pearson correlation: rho = Cov(x, y) / (sigma_x sigma_y). Measures *linear* co-movement. */
export function pearson(xs: readonly number[], ys: readonly number[]): number {
  if (xs.length !== ys.length) throw new Error("pearson: length mismatch");
  const mx = mean(xs);
  const my = mean(ys);
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < xs.length; i++) {
    const dx = xs[i]! - mx;
    const dy = ys[i]! - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  return sxy / Math.sqrt(sxx * syy);
}

/** Spearman correlation = Pearson on ranks. Robust to outliers and any monotonic transform. */
export function spearman(xs: readonly number[], ys: readonly number[]): number {
  return pearson(ranks(xs), ranks(ys));
}

// ---------------------------------------------------------------- distributions

/** erf via Abramowitz & Stegun 7.1.26 (|error| < 1.5e-7). */
export function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-ax * ax);
  return sign * y;
}

/** Standard normal CDF Phi(z). */
export function normalCdf(z: number): number {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

/** ln Gamma(x) via the Lanczos approximation (g = 7, n = 9). */
export function logGamma(x: number): number {
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  x -= 1;
  let a = c[0]!;
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += c[i]! / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Continued fraction for the incomplete beta (Numerical Recipes `betacf`, modified Lentz). */
function betacf(a: number, b: number, x: number): number {
  const EPS = 3e-14;
  const FPMIN = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** Regularized incomplete beta I_x(a, b). */
export function incompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const lbt = logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x);
  const bt = Math.exp(lbt);
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/** Student-t CDF with `df` degrees of freedom. */
export function studentTCdf(t: number, df: number): number {
  const x = df / (df + t * t);
  const tail = 0.5 * incompleteBeta(x, df / 2, 0.5);
  return t >= 0 ? 1 - tail : tail;
}

// ---------------------------------------------------------------- hypothesis tests

export interface TestResult {
  statistic: number;
  pValue: number;
}

/** One-sample t-test of H0: mean = mu0 (two-sided). */
export function tTest(xs: readonly number[], mu0 = 0): TestResult & { df: number } {
  const n = xs.length;
  const se = stdev(xs) / Math.sqrt(n);
  const t = (mean(xs) - mu0) / se;
  const df = n - 1;
  return { statistic: t, df, pValue: 2 * (1 - studentTCdf(Math.abs(t), df)) };
}

/**
 * Two-proportion z-test (two-sided): is p1 = k1/n1 different from p2 = k2/n2?
 * z = (p1 - p2) / sqrt(p(1-p)(1/n1 + 1/n2)), with pooled p = (k1+k2)/(n1+n2).
 */
export function twoProportionZTest(k1: number, n1: number, k2: number, n2: number): TestResult {
  const p1 = k1 / n1;
  const p2 = k2 / n2;
  const p = (k1 + k2) / (n1 + n2);
  const z = (p1 - p2) / Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  return { statistic: z, pValue: 2 * (1 - normalCdf(Math.abs(z))) };
}

/** Exact one-sided binomial test, H1: success probability > p0. Returns P(X >= k | n, p0). */
export function binomialTestGreater(k: number, n: number, p0: number): TestResult {
  let p = 0;
  for (let i = k; i <= n; i++) {
    const logPmf =
      logGamma(n + 1) - logGamma(i + 1) - logGamma(n - i + 1) + i * Math.log(p0) + (n - i) * Math.log(1 - p0);
    p += Math.exp(logPmf);
  }
  return { statistic: k / n, pValue: Math.min(1, p) };
}

/**
 * Moving-block bootstrap confidence interval for a statistic.
 * Blocks of consecutive observations are resampled so serial dependence
 * (e.g. several level touches in the same week) is preserved. blockSize = 1
 * gives the ordinary i.i.d. bootstrap.
 */
export function bootstrapCI(
  xs: readonly number[],
  stat: (sample: number[]) => number,
  opts: { rng: Rng; iterations?: number; alpha?: number; blockSize?: number },
): { estimate: number; lo: number; hi: number } {
  const { rng, iterations = 2000, alpha = 0.05, blockSize = 1 } = opts;
  const n = xs.length;
  const b = Math.max(1, Math.min(blockSize, n));
  const draws: number[] = [];
  for (let it = 0; it < iterations; it++) {
    const sample: number[] = [];
    while (sample.length < n) {
      const start = Math.floor(rng() * (n - b + 1));
      for (let k = 0; k < b && sample.length < n; k++) sample.push(xs[start + k]!);
    }
    draws.push(stat(sample));
  }
  return { estimate: stat([...xs]), lo: quantile(draws, alpha / 2), hi: quantile(draws, 1 - alpha / 2) };
}
