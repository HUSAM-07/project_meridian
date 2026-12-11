/** One OHLCV bar. `t` is the bar's open time in epoch milliseconds, UTC. */
export interface Bar {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}
