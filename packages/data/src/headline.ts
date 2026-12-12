/**
 * Headline figures as first published, from FRED/ALFRED vintages. Shared by the historical release
 * table (apps/backtest) and the live event Workflow, so both read a print the same way.
 */
import { fetchFred } from "./fred.js";
import { FRED_RELEASES } from "./fred.js";
import type { Fetch } from "./http.js";

export const HEADLINES = {
  /** CPI-U, seasonally adjusted, m/m %. BLS publishes it rounded to 0.1. */
  CPI: { releaseId: FRED_RELEASES.CPI, series: "CPIAUCSL", decimals: 1, compute: (level: number, prev: number) => (level / prev - 1) * 100 },
  /** Total nonfarm payrolls, change in thousands. */
  NFP: { releaseId: FRED_RELEASES.EMPLOYMENT, series: "PAYEMS", decimals: 0, compute: (level: number, prev: number) => level - prev },
} as const;
export type HeadlineRelease = keyof typeof HEADLINES;

export interface Headline {
  refMonth: string;
  /** Unrounded, computed from the index/level as first published. */
  actual: number;
  /** Rounded the way the agency publishes it: what a consensus forecast is compared with. */
  published: number;
  level: number;
  prevLevel: number;
}

const addDays = (ymd: string, n: number) => new Date(Date.parse(ymd) + n * 86_400_000).toISOString().slice(0, 10);

/** The latest month in the vintage of `date` (i.e. what was known at the end of that day). */
export async function fetchHeadline(release: HeadlineRelease, date: string, apiKey: string, fetchImpl: Fetch = fetch): Promise<Headline | null> {
  const spec = HEADLINES[release];
  const obs = await fetchFred({ seriesId: spec.series, apiKey, observationStart: addDays(date, -200), realtimeStart: date, realtimeEnd: date }, fetchImpl);
  const vals = obs.filter((o) => o.value !== null);
  const last = vals.at(-1), prev = vals.at(-2);
  if (!last || !prev) return null;
  const actual = spec.compute(last.value!, prev.value!);
  const f = 10 ** spec.decimals;
  return { refMonth: last.obsDate, actual, published: Math.round(actual * f) / f, level: last.value!, prevLevel: prev.value! };
}

/** First of the month before `date`: the reference month a CPI or jobs report released on `date` covers. */
export function expectedRefMonth(date: string): string {
  const d = new Date(Date.parse(date));
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 10);
}
