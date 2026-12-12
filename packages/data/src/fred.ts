/**
 * FRED / ALFRED. Vintage-aware: every observation carries the real-time window in which
 * that value was the published one, so backtests can ask "what was known on date D?".
 */
import { z } from "zod";
import { getJson, type Fetch } from "./http.js";

/**
 * Market-observed series MERIDIAN tracks (not revised in practice, so no vintage query needed).
 * The two ICE BofA spreads only have 3 years on FRED: archive them now.
 * Note: output_type=4 on a daily series exceeds FRED's 2,000-vintage cap per request; revisable
 * macro series (Phase 6) must chunk the real-time window.
 */
export const FRED_SERIES = [
  "DGS2", "DGS5", "DGS10", "DGS30", "T10Y2Y", "DFF", "SOFR", "T10YIE",
  "BAMLH0A0HYM2", "BAMLC0A0CM",
] as const;

const Obs = z.object({
  realtime_start: z.string(),
  realtime_end: z.string(),
  date: z.string(),
  value: z.string(),
});
const Resp = z.object({ observations: z.array(Obs) });

export interface MacroObs {
  seriesId: string;
  obsDate: string;
  value: number | null; // FRED uses "." for missing
  realtimeStart: string;
  realtimeEnd: string;
}

export interface FredQuery {
  seriesId: string;
  apiKey: string;
  observationStart?: string;
  /** Pass a range to get every vintage published in it (ALFRED). Defaults to today's view. */
  realtimeStart?: string;
  realtimeEnd?: string;
  /** 1 = observations by real-time period (default), 4 = initial release only. */
  outputType?: 1 | 2 | 3 | 4;
}

export function fredUrl(q: FredQuery): string {
  const p = new URLSearchParams({ series_id: q.seriesId, api_key: q.apiKey, file_type: "json" });
  if (q.observationStart) p.set("observation_start", q.observationStart);
  // Initial-release values (output_type 4) only exist across vintages, so the real-time window must
  // span them all; FRED's sentinels for "all of history" are 1776-07-04 .. 9999-12-31.
  const allVintages = q.outputType === 4;
  const rtStart = q.realtimeStart ?? (allVintages ? "1776-07-04" : undefined);
  const rtEnd = q.realtimeEnd ?? (allVintages ? "9999-12-31" : undefined);
  if (rtStart) p.set("realtime_start", rtStart);
  if (rtEnd) p.set("realtime_end", rtEnd);
  if (q.outputType) p.set("output_type", String(q.outputType));
  return `https://api.stlouisfed.org/fred/series/observations?${p}`;
}

export function parseFred(seriesId: string, json: unknown): MacroObs[] {
  return Resp.parse(json).observations.map((o) => ({
    seriesId,
    obsDate: o.date,
    value: o.value === "." ? null : Number(o.value),
    realtimeStart: o.realtime_start,
    realtimeEnd: o.realtime_end,
  }));
}

export async function fetchFred(q: FredQuery, fetchImpl: Fetch = fetch): Promise<MacroObs[]> {
  return parseFred(q.seriesId, await getJson(fredUrl(q), {}, fetchImpl));
}

/** FRED release ids used by MERIDIAN. */
export const FRED_RELEASES = { CPI: 10, EMPLOYMENT: 50 } as const; // FOMC dates: see fomc.ts

const DatesResp = z.object({ release_dates: z.array(z.object({ date: z.string() })) });

/** Every date a release published (past and, with includeFuture, scheduled). Includes non-headline updates. */
export async function fetchReleaseDates(
  q: { releaseId: number; apiKey: string; from: string; includeFuture?: boolean },
  fetchImpl: Fetch = fetch,
): Promise<string[]> {
  const p = new URLSearchParams({
    release_id: String(q.releaseId),
    api_key: q.apiKey,
    file_type: "json",
    realtime_start: q.from,
    realtime_end: "9999-12-31",
    include_release_dates_with_no_data: q.includeFuture ? "true" : "false",
    sort_order: "asc",
    limit: "10000",
  });
  const json = await getJson(`https://api.stlouisfed.org/fred/release/dates?${p}`, {}, fetchImpl);
  return DatesResp.parse(json).release_dates.map((d) => d.date);
}
