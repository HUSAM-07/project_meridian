/**
 * Synthetic markets for sanity checks. A geometric Brownian motion (GBM) has no memory,
 * so *no* level method should beat random levels on it. If one does, the backtest is
 * leaking future information.
 */
import type { Bar } from "./types.js";
import { normal, type Rng } from "./rng.js";

export function gbmBars(opts: {
  rng: Rng;
  days: number;
  start?: number;
  annualDrift?: number;
  annualVol?: number;
  stepsPerDay?: number;
  startTime?: number;
}): Bar[] {
  const { rng, days, start = 100, annualDrift = 0.07, annualVol = 0.18, stepsPerDay = 78, startTime = Date.UTC(2016, 0, 4) } = opts;
  const dt = 1 / (252 * stepsPerDay);
  const drift = (annualDrift - 0.5 * annualVol ** 2) * dt;
  const diff = annualVol * Math.sqrt(dt);
  const bars: Bar[] = [];
  let p = start;
  for (let d = 0; d < days; d++) {
    const o = p;
    let h = p;
    let l = p;
    for (let s = 0; s < stepsPerDay; s++) {
      p *= Math.exp(drift + diff * normal(rng));
      h = Math.max(h, p);
      l = Math.min(l, p);
    }
    bars.push({ t: startTime + d * 86_400_000, o, h, l, c: p, v: Math.round(1e6 * Math.exp(0.3 * normal(rng))) });
  }
  return bars;
}
