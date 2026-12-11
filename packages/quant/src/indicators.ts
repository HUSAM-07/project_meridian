/**
 * Technical indicators. Each output array is aligned with its input:
 * out[i] uses data up to and including index i only (no look-ahead), and is
 * NaN during warm-up. See docs/learn/02-support-resistance.md (section "Indicators").
 */
import type { Bar } from "./types.js";

export function sma(xs: readonly number[], n: number): number[] {
  const out = new Array<number>(xs.length).fill(NaN);
  let s = 0;
  for (let i = 0; i < xs.length; i++) {
    s += xs[i]!;
    if (i >= n) s -= xs[i - n]!;
    if (i >= n - 1) out[i] = s / n;
  }
  return out;
}

/** EMA with alpha = 2/(n+1), seeded with the SMA of the first n values. */
export function ema(xs: readonly number[], n: number): number[] {
  const out = new Array<number>(xs.length).fill(NaN);
  if (xs.length < n) return out;
  const alpha = 2 / (n + 1);
  let e = 0;
  for (let i = 0; i < n; i++) e += xs[i]!;
  e /= n;
  out[n - 1] = e;
  for (let i = n; i < xs.length; i++) {
    e = alpha * xs[i]! + (1 - alpha) * e;
    out[i] = e;
  }
  return out;
}

/** True range: the bar's range extended to include a gap from the previous close. */
export function trueRange(bars: readonly Bar[]): number[] {
  return bars.map((b, i) => {
    if (i === 0) return b.h - b.l;
    const pc = bars[i - 1]!.c;
    return Math.max(b.h - b.l, Math.abs(b.h - pc), Math.abs(b.l - pc));
  });
}

/**
 * Wilder's smoothing: first value = simple mean of the first n inputs,
 * then s_t = (s_{t-1} (n-1) + x_t) / n  (an EMA with alpha = 1/n).
 */
function wilder(xs: readonly number[], n: number, firstIndex: number): number[] {
  const out = new Array<number>(xs.length).fill(NaN);
  if (xs.length < firstIndex + n) return out;
  let s = 0;
  for (let i = firstIndex; i < firstIndex + n; i++) s += xs[i]!;
  s /= n;
  out[firstIndex + n - 1] = s;
  for (let i = firstIndex + n; i < xs.length; i++) {
    s = (s * (n - 1) + xs[i]!) / n;
    out[i] = s;
  }
  return out;
}

/** Average True Range (Wilder). MERIDIAN's universal "how far is far" unit. */
export function atr(bars: readonly Bar[], n = 14): number[] {
  // TR[0] lacks a previous close, so start smoothing at index 1 like Wilder.
  return wilder(trueRange(bars), n, 1);
}

/**
 * RSI (Wilder): RS = avgGain / avgLoss over n periods (Wilder-smoothed),
 * RSI = 100 - 100 / (1 + RS). First value appears at index n.
 */
export function rsi(closes: readonly number[], n = 14): number[] {
  const gains = [0];
  const losses = [0];
  for (let i = 1; i < closes.length; i++) {
    const d = closes[i]! - closes[i - 1]!;
    gains.push(Math.max(d, 0));
    losses.push(Math.max(-d, 0));
  }
  const ag = wilder(gains, n, 1);
  const al = wilder(losses, n, 1);
  return ag.map((g, i) => {
    const l = al[i]!;
    if (Number.isNaN(g)) return NaN;
    if (l === 0) return 100;
    return 100 - 100 / (1 + g / l);
  });
}

/** Bollinger Bands: SMA(n) +/- k * population stdev over the same window. */
export function bollinger(closes: readonly number[], n = 20, k = 2): { mid: number[]; upper: number[]; lower: number[] } {
  const mid = sma(closes, n);
  const upper = new Array<number>(closes.length).fill(NaN);
  const lower = new Array<number>(closes.length).fill(NaN);
  for (let i = n - 1; i < closes.length; i++) {
    let ss = 0;
    for (let j = i - n + 1; j <= i; j++) ss += (closes[j]! - mid[i]!) ** 2;
    const sd = Math.sqrt(ss / n);
    upper[i] = mid[i]! + k * sd;
    lower[i] = mid[i]! - k * sd;
  }
  return { mid, upper, lower };
}

/** Anchored VWAP from the first bar: sum(typical price * volume) / sum(volume), typical = (H+L+C)/3. */
export function vwap(bars: readonly Bar[]): number[] {
  let pv = 0;
  let vol = 0;
  return bars.map((b) => {
    pv += ((b.h + b.l + b.c) / 3) * b.v;
    vol += b.v;
    return vol > 0 ? pv / vol : NaN;
  });
}
