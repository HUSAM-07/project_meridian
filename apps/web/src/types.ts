// Shapes returned by the worker's /api and by public/research.json.

export interface Bar { t: number; o: number; h: number; l: number; c: number; v: number }
export interface Level { price: number; kind: "support" | "resistance"; touches: number; strength: number; distanceAtr: number }
export interface Market { symbol: string; asOf: number; close: number; prevClose: number; atr: number; bars: Bar[]; levels: Level[] }

export interface Job { job: string; last_ts: number; last_ok_ts: number | null; last_ok: number }
export interface Status { now: number; jobs: Job[]; consensusSnapshots: number; consensusSince: number | null }

export interface Rates {
  curve: { asOf: string; prior: string | null; tenors: { tenor: string; now: number; prior: number | null }[] } | null;
  series: { id: string; value: number | null; change: number | null; since?: string | null; asOf: string | null }[];
}

export interface NextRelease { release: string; ts: number; forecast: number | null; previous: number | null; unit: string | null; snapshotTs: number | null }

export interface Study {
  release: string;
  symbol: string;
  n: number;
  volRatio30m: number;
  decay: { minute: number; ratio: number }[];
  beta5m: { bpPerSigma: number; p: number };
  betaClose: { bpPerSigma: number; p: number };
}
export interface HistoryRow {
  release: string;
  date: string;
  actual: number;
  expected: number;
  S: number;
  etf: Record<string, { r5m: number; volRatio: number | null }>;
}
export interface Research { generated: string; method: string; studies: Study[]; history: HistoryRow[] }
