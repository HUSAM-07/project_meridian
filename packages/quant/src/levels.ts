/**
 * Algorithmic support & resistance. See docs/learn/02-support-resistance.md.
 *
 * Pipeline, evaluated "as of" bar index `asOf` using only bars[0..asOf]:
 *   1. swing pivots  — local highs/lows, kept only if prominent (in ATR units)
 *                      and *confirmed* (enough bars have printed to their right)
 *   2. clustering    — pivots within `clusterATR` * ATR of each other merge into one level
 *   3. density       — a volume-weighted Gaussian KDE over typical prices scores how much
 *                      trading happened near each level
 *   4. scoring       — strength = log(1 + touches) * (0.5 + 0.5 * density) * recency
 */
import type { Bar } from "./types.js";

export interface Pivot {
  index: number;
  price: number;
  kind: "high" | "low";
  /** How far price travelled away from the pivot inside its window (price units). */
  prominence: number;
}

export interface Level {
  price: number;
  /** Relative to the close at `asOf`: below = support, above = resistance. */
  kind: "support" | "resistance";
  strength: number;
  touches: number;
  firstIndex: number;
  lastIndex: number;
  /** Volume-weighted KDE density at the level, normalized to [0, 1] within the window. */
  density: number;
}

export interface LevelParams {
  /** Bars of history the detector looks back over. */
  lookback: number;
  /** Bars on each side a pivot must dominate. The right side is also the confirmation lag. */
  pivotWindow: number;
  /** Minimum pivot prominence, in ATRs. */
  minProminenceATR: number;
  /** Pivots closer than this many ATRs merge into one level. */
  clusterATR: number;
  /** KDE bandwidth h, in ATRs. */
  kdeBandwidthATR: number;
  /** Recency half-life of a level's last touch, in bars. */
  halfLifeBars: number;
  /** Keep the strongest N levels. */
  maxLevels: number;
}

export const DEFAULT_LEVEL_PARAMS: LevelParams = {
  lookback: 250,
  pivotWindow: 5,
  minProminenceATR: 1.0,
  clusterATR: 0.5,
  kdeBandwidthATR: 0.5,
  halfLifeBars: 60,
  maxLevels: 8,
};

/**
 * Swing pivots in bars[from..to]. A bar is a pivot high when its high is strictly above
 * the `w` bars before it and at least as high as the `w` bars after it (ties resolve to the
 * first bar). Only pivots with index + w <= to are returned: the rest are not yet confirmed.
 */
export function findPivots(bars: readonly Bar[], from: number, to: number, w: number): Pivot[] {
  const out: Pivot[] = [];
  for (let i = Math.max(from + w, w); i + w <= to; i++) {
    const b = bars[i]!;
    let isHigh = true;
    let isLow = true;
    let minLow = b.l;
    let maxHigh = b.h;
    for (let j = i - w; j <= i + w; j++) {
      if (j === i) continue;
      const o = bars[j]!;
      if (j < i ? o.h >= b.h : o.h > b.h) isHigh = false;
      if (j < i ? o.l <= b.l : o.l < b.l) isLow = false;
      minLow = Math.min(minLow, o.l);
      maxHigh = Math.max(maxHigh, o.h);
    }
    if (isHigh) out.push({ index: i, price: b.h, kind: "high", prominence: b.h - minLow });
    if (isLow) out.push({ index: i, price: b.l, kind: "low", prominence: maxHigh - b.l });
  }
  return out;
}

/** Gaussian kernel density of `prices` (weighted) evaluated at `x`: f(x) = sum w_i K((x - p_i)/h) / (h sum w_i). */
export function kde(x: number, prices: readonly number[], weights: readonly number[], h: number): number {
  let s = 0;
  let ws = 0;
  for (let i = 0; i < prices.length; i++) {
    const u = (x - prices[i]!) / h;
    s += weights[i]! * Math.exp(-0.5 * u * u);
    ws += weights[i]!;
  }
  return s / (ws * h * Math.sqrt(2 * Math.PI));
}

/**
 * Volume profile: total volume traded in each price bin (a bar's volume is assigned to the
 * bin of its typical price). The point of control (POC) is the bin with the most volume.
 */
export function volumeProfile(bars: readonly Bar[], binSize: number): { bins: { price: number; volume: number }[]; poc: number } {
  const map = new Map<number, number>();
  for (const b of bars) {
    const tp = (b.h + b.l + b.c) / 3;
    const k = Math.floor(tp / binSize);
    map.set(k, (map.get(k) ?? 0) + b.v);
  }
  const bins = [...map.entries()].sort((a, b) => a[0] - b[0]).map(([k, volume]) => ({ price: (k + 0.5) * binSize, volume }));
  const poc = bins.reduce((best, b) => (b.volume > best.volume ? b : best), bins[0] ?? { price: NaN, volume: 0 }).price;
  return { bins, poc };
}

/**
 * Detect S/R levels as of `asOf`, using only bars[0..asOf].
 * @param atrAtAsOf ATR known at asOf (pass atr(bars)[asOf]); the unit for every tolerance.
 */
export function detectLevels(
  bars: readonly Bar[],
  asOf: number,
  atrAtAsOf: number,
  params: LevelParams = DEFAULT_LEVEL_PARAMS,
): Level[] {
  if (!(atrAtAsOf > 0)) return [];
  const from = Math.max(0, asOf - params.lookback + 1);
  const pivots = findPivots(bars, from, asOf, params.pivotWindow).filter(
    (p) => p.prominence >= params.minProminenceATR * atrAtAsOf,
  );
  if (pivots.length === 0) return [];

  // 2. single-linkage clustering on sorted prices
  pivots.sort((a, b) => a.price - b.price);
  const tol = params.clusterATR * atrAtAsOf;
  const clusters: Pivot[][] = [[pivots[0]!]];
  for (let i = 1; i < pivots.length; i++) {
    const cur = clusters[clusters.length - 1]!;
    if (pivots[i]!.price - cur[cur.length - 1]!.price <= tol) cur.push(pivots[i]!);
    else clusters.push([pivots[i]!]);
  }

  // 3. volume-weighted KDE over the window's typical prices
  const window = bars.slice(from, asOf + 1);
  const tps = window.map((b) => (b.h + b.l + b.c) / 3);
  const vols = window.map((b) => b.v);
  const h = params.kdeBandwidthATR * atrAtAsOf;
  const lo = Math.min(...window.map((b) => b.l));
  const hi = Math.max(...window.map((b) => b.h));
  let maxDensity = 0;
  for (let k = 0; k <= 200; k++) maxDensity = Math.max(maxDensity, kde(lo + ((hi - lo) * k) / 200, tps, vols, h));

  // 4. score
  const close = bars[asOf]!.c;
  const levels: Level[] = clusters.map((c) => {
    const wsum = c.reduce((s, p) => s + p.prominence, 0);
    const price = c.reduce((s, p) => s + p.price * p.prominence, 0) / wsum;
    const lastIndex = Math.max(...c.map((p) => p.index));
    const density = maxDensity > 0 ? kde(price, tps, vols, h) / maxDensity : 0;
    const recency = Math.pow(0.5, (asOf - lastIndex) / params.halfLifeBars);
    return {
      price,
      kind: price < close ? "support" : "resistance",
      strength: Math.log1p(c.length) * (0.5 + 0.5 * density) * recency,
      touches: c.length,
      firstIndex: Math.min(...c.map((p) => p.index)),
      lastIndex,
      density,
    };
  });
  return levels.sort((a, b) => b.strength - a.strength).slice(0, params.maxLevels);
}
