/**
 * The S/R experiment: do algorithmically detected levels hold more often than random lines?
 * Pure function of the bars, so it runs identically on real and synthetic data.
 */
import {
  DEFAULT_EVAL_PARAMS, DEFAULT_LEVEL_PARAMS, atr, bootstrapCI, detectLevels, evaluateLevels, mean,
  mulberry32, summarize, twoProportionZTest, type Bar, type EvalParams, type EvalSummary, type LevelParams,
} from "@meridian/quant";

export interface ExperimentResult {
  bars: number;
  detected: EvalSummary & { ci95: [number, number] };
  random: EvalSummary & { seeds: number };
  edge: number;
  zTest: { z: number; p: number };
  params: { level: LevelParams; eval: EvalParams };
}

export function runExperiment(
  bars: readonly Bar[],
  opts: { level?: LevelParams; eval?: EvalParams; randomSeeds?: number } = {},
): ExperimentResult {
  const lp = opts.level ?? DEFAULT_LEVEL_PARAMS;
  const ep = opts.eval ?? DEFAULT_EVAL_PARAMS;
  const seeds = opts.randomSeeds ?? 20;
  const atrs = atr(bars, 14);

  // Cache detections: the random baseline draws the *same number* of levels at each refit.
  const cache = new Map<number, number[]>();
  const detected = (t: number): number[] => {
    let lv = cache.get(t);
    if (!lv) {
      lv = detectLevels(bars, t, atrs[t]!, lp).map((l) => l.price);
      cache.set(t, lv);
    }
    return lv;
  };
  const detEvents = evaluateLevels(bars, atrs, detected, ep);

  const randEvents = [];
  for (let s = 0; s < seeds; s++) {
    const rng = mulberry32(1000 + s);
    const random = (t: number): number[] => {
      const from = Math.max(0, t - lp.lookback + 1);
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = from; i <= t; i++) {
        lo = Math.min(lo, bars[i]!.l);
        hi = Math.max(hi, bars[i]!.h);
      }
      return detected(t).map(() => lo + rng() * (hi - lo));
    };
    randEvents.push(...evaluateLevels(bars, atrs, random, ep));
  }

  const det = summarize(detEvents);
  const rnd = summarize(randEvents);
  // Resolved outcomes in time order; block bootstrap keeps clustered touches together.
  const resolved = detEvents.filter((e) => e.outcome !== "timeout").map((e) => (e.outcome === "bounce" ? 1 : 0));
  const ci = resolved.length > 10 ? bootstrapCI(resolved, mean, { rng: mulberry32(7), iterations: 2000, blockSize: 10 }) : { lo: NaN, hi: NaN };
  const zt = twoProportionZTest(det.bounces, det.bounces + det.breaks, rnd.bounces, rnd.bounces + rnd.breaks);

  return {
    bars: bars.length,
    detected: { ...det, ci95: [ci.lo, ci.hi] },
    random: { ...rnd, seeds },
    edge: det.bounceRate - rnd.bounceRate,
    zTest: { z: zt.statistic, p: zt.pValue },
    params: { level: lp, eval: ep },
  };
}

export function formatResult(name: string, r: ExperimentResult): string {
  const pct = (x: number) => `${(100 * x).toFixed(1)}%`;
  return [
    `── ${name} (${r.bars} bars) ──`,
    `detected levels : ${r.detected.events} touches, bounce rate ${pct(r.detected.bounceRate)}  (95% block-bootstrap CI ${pct(r.detected.ci95[0])}–${pct(r.detected.ci95[1])})`,
    `random levels   : ${r.random.events} touches over ${r.random.seeds} seeds, bounce rate ${pct(r.random.bounceRate)}`,
    `edge            : ${(100 * r.edge).toFixed(1)} pts   z = ${r.zTest.z.toFixed(2)}   p = ${r.zTest.p.toFixed(4)}`,
  ].join("\n");
}
