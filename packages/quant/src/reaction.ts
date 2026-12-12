/**
 * Market reaction to one scheduled release, measured on 1-minute bars. Shared by the historical
 * event study (apps/backtest) and the live event Workflow (apps/worker), so both produce the
 * same numbers by construction. Returns and vols are in basis points; a window whose bars do
 * not exist yet (or are stale) comes back as NaN.
 */
import { logRetBetween, realizedVolBetween } from "./eventstudy.js";
import { mean } from "./stats.js";
import type { Bar } from "./types.js";

const M = 60_000;
const BP = 1e4;
/** 24 five-minute buckets: the two hours after the release. */
export const DECAY_BUCKETS = 24;

export interface EventMeasures {
  /** T−30m → T: drift into the release. */
  pre: number;
  r1m: number;
  r5m: number;
  r30m: number;
  /** T → that day's 16:00 ET close. */
  rClose: number;
  /** T → next session's 16:00 ET close. */
  rNext: number;
  /** Realized vol T → T+30m, and T−30m → T. */
  rv30: number;
  rvPre: number;
  decay: number[];
}

export interface ControlMeasures {
  rv30Ctrl: number;
  rvPreCtrl: number;
  decayCtrl: number[];
}

/** Everything measured on the event day itself. `T` is the release instant (UTC ms). */
export function eventMeasures(bars: readonly Bar[], T: number, closeTs: number, nextCloseTs: number | null): EventMeasures {
  const ret = (to: number) => logRetBetween(bars, T, to) * BP;
  return {
    pre: logRetBetween(bars, T - 30 * M, T) * BP,
    r1m: ret(T + M),
    r5m: ret(T + 5 * M),
    r30m: ret(T + 30 * M),
    rClose: ret(closeTs),
    rNext: nextCloseTs === null ? NaN : ret(nextCloseTs),
    rv30: realizedVolBetween(bars, T, T + 30 * M) * BP,
    rvPre: realizedVolBetween(bars, T - 30 * M, T) * BP,
    decay: Array.from({ length: DECAY_BUCKETS }, (_, k) => realizedVolBetween(bars, T + k * 5 * M, T + (k + 1) * 5 * M) * BP),
  };
}

/**
 * The same clock windows on quiet control days. `controlT` holds, for each control day, the
 * instant with the release's clock time (e.g. 08:30 ET). Each window averages across days.
 */
export function controlMeasures(bars: readonly Bar[], controlT: readonly number[]): ControlMeasures {
  const rv = (from: number, to: number) => mean(controlT.map((c) => realizedVolBetween(bars, c + from, c + to)).filter(Number.isFinite)) * BP;
  return {
    rv30Ctrl: rv(0, 30 * M),
    rvPreCtrl: rv(-30 * M, 0),
    decayCtrl: Array.from({ length: DECAY_BUCKETS }, (_, k) => rv(k * 5 * M, (k + 1) * 5 * M)),
  };
}
