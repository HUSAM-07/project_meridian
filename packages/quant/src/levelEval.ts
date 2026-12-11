/**
 * Walk-forward evaluation of price levels. See docs/learn/05-backtesting.md.
 *
 * Every `refitEvery` bars, a level provider is asked for levels using data up to bar t
 * only. Those levels are then frozen and tested on bars t+1 .. t+refitEvery:
 *
 *   approach : the bar comes within `touchATR` ATRs of a level after the previous bar did not
 *   bounce   : a later close (or the same bar's close) moves `bounceATR` ATRs away on the
 *              side the level is supposed to defend
 *   break    : a close goes `breakATR` ATRs through the level (checked first, conservative)
 *   timeout  : neither within `horizon` bars
 *
 * The ATR used for an approach on bar j is ATR[j-1], which is fully known before bar j opens.
 */
import type { Bar } from "./types.js";

export type Outcome = "bounce" | "break" | "timeout";

export interface LevelEvent {
  level: number;
  side: "support" | "resistance";
  setIndex: number;
  touchIndex: number;
  outcome: Outcome;
  barsToOutcome: number;
}

export interface EvalParams {
  warmup: number;
  refitEvery: number;
  horizon: number;
  touchATR: number;
  bounceATR: number;
  breakATR: number;
}

export const DEFAULT_EVAL_PARAMS: EvalParams = {
  warmup: 260,
  refitEvery: 5,
  horizon: 20,
  touchATR: 0.25,
  bounceATR: 1.0,
  breakATR: 0.5,
};

export type LevelProvider = (t: number) => number[];

export function evaluateLevels(bars: readonly Bar[], atrs: readonly number[], provider: LevelProvider, p: EvalParams = DEFAULT_EVAL_PARAMS): LevelEvent[] {
  const events: LevelEvent[] = [];
  const n = bars.length;
  for (let t = p.warmup; t < n - 1; t += p.refitEvery) {
    const levels = provider(t);
    const used = new Set<number>();
    const end = Math.min(t + p.refitEvery, n - 1);
    for (let j = t + 1; j <= end; j++) {
      const a = atrs[j - 1]!;
      if (!(a > 0)) continue;
      const prev = bars[j - 1]!;
      const bar = bars[j]!;
      for (let li = 0; li < levels.length; li++) {
        if (used.has(li)) continue;
        const L = levels[li]!;
        const band = p.touchATR * a;
        let side: "support" | "resistance";
        if (prev.c > L && prev.l > L + band && bar.l <= L + band) side = "support";
        else if (prev.c < L && prev.h < L - band && bar.h >= L - band) side = "resistance";
        else continue;
        used.add(li);
        let outcome: Outcome = "timeout";
        let k = j;
        for (; k <= Math.min(j + p.horizon, n - 1); k++) {
          const c = bars[k]!.c;
          const brk = side === "support" ? c <= L - p.breakATR * a : c >= L + p.breakATR * a;
          const bnc = side === "support" ? c >= L + p.bounceATR * a : c <= L - p.bounceATR * a;
          if (brk) {
            outcome = "break";
            break;
          }
          if (bnc) {
            outcome = "bounce";
            break;
          }
        }
        events.push({ level: L, side, setIndex: t, touchIndex: j, outcome, barsToOutcome: k - j });
      }
    }
  }
  return events;
}

export interface EvalSummary {
  events: number;
  bounces: number;
  breaks: number;
  timeouts: number;
  /** bounces / (bounces + breaks): timeouts are excluded. */
  bounceRate: number;
}

export function summarize(events: readonly LevelEvent[]): EvalSummary {
  const bounces = events.filter((e) => e.outcome === "bounce").length;
  const breaks = events.filter((e) => e.outcome === "break").length;
  return {
    events: events.length,
    bounces,
    breaks,
    timeouts: events.length - bounces - breaks,
    bounceRate: bounces / (bounces + breaks),
  };
}
