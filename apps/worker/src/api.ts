/**
 * Read-only JSON API behind the dashboard. Every handler returns plain data; nothing here writes.
 * Responses are cached at the edge (Cache API) for a few minutes so the UI is cheap to reload.
 */
import { BLS_CPI_DATES, BLS_EMPSIT_DATES, FOMC_DECISIONS, FRED_RELEASES, fetchAlpacaBars, fetchReleaseDates, nyToUtc, parseTreasuryCsv } from "@meridian/data";
import { atr, detectLevels } from "@meridian/quant";

export const SYMBOLS = ["SPY", "QQQ", "IWM", "TLT"] as const;
type Symbol = (typeof SYMBOLS)[number];

const DAY = 86_400_000;
const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const json = (data: unknown, status = 200, maxAge = 0) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", ...(maxAge ? { "cache-control": `public, max-age=${maxAge}` } : {}) },
  });

/** Bump to invalidate every cached API response after a change in what a handler returns. */
const CACHE_VERSION = "2";

/** Serve from the edge cache, or compute, store for `ttl` seconds and return. */
export async function cached(req: Request, ttl: number, ctx: ExecutionContext, fn: () => Promise<unknown>): Promise<Response> {
  const cache = caches.default;
  const url = new URL(req.url);
  url.searchParams.set("_v", CACHE_VERSION);
  const key = new Request(url.toString(), { method: "GET" });
  const hit = await cache.match(key);
  if (hit) return hit;
  const res = json(await fn(), 200, ttl);
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}

/** Last run of each archive job, so the status bar can say what is fresh and what is failing. */
export async function status(env: Env) {
  const { results } = await env.DB.prepare(
    `SELECT job,
            MAX(ts_utc) AS last_ts,
            MAX(CASE WHEN ok = 1 THEN ts_utc END) AS last_ok_ts,
            (SELECT ok FROM archive_log b WHERE b.job = a.job ORDER BY ts_utc DESC LIMIT 1) AS last_ok
     FROM archive_log a GROUP BY job ORDER BY job`,
  ).all<{ job: string; last_ts: number; last_ok_ts: number | null; last_ok: number }>();
  const snaps = await env.DB.prepare("SELECT COUNT(*) AS n, MIN(snapshot_ts) AS since FROM forecast_snapshots").first<{ n: number; since: number | null }>();
  return { now: Date.now(), jobs: results, consensusSnapshots: snaps?.n ?? 0, consensusSince: snaps?.since ?? null };
}

/** Daily bars for one ETF plus today's strongest support/resistance levels (same detector as the backtest). */
export async function market(env: Env, symbol: Symbol) {
  if (!env.ALPACA_KEY_ID || !env.ALPACA_SECRET_KEY) throw new Error("ALPACA_KEY_ID / ALPACA_SECRET_KEY secrets not set");
  const now = Date.now();
  // Basic plan: SIP history excludes the latest 15 minutes, so stop the request 16 minutes back.
  const bars = await fetchAlpacaBars({
    symbol,
    timeframe: "1Day",
    start: isoDate(now - 420 * DAY),
    end: new Date(now - 16 * 60_000).toISOString(),
    auth: { keyId: env.ALPACA_KEY_ID, secretKey: env.ALPACA_SECRET_KEY },
  });
  if (bars.length < 30) throw new Error(`only ${bars.length} bars for ${symbol}`);
  const last = bars.length - 1;
  const a = atr(bars)[last]!;
  const levels = detectLevels(bars, last, a).map((l) => ({
    price: l.price,
    kind: l.kind,
    touches: l.touches,
    strength: l.strength,
    distanceAtr: (l.price - bars[last]!.c) / a,
  }));
  return { symbol, asOf: bars[last]!.t, close: bars[last]!.c, prevClose: bars[last - 1]!.c, atr: a, bars: bars.slice(-260), levels };
}

const RATE_SERIES = ["DFF", "SOFR", "T10Y2Y", "T10YIE", "BAMLH0A0HYM2", "BAMLC0A0CM"] as const;

async function latestKey(env: Env, prefix: string): Promise<string | null> {
  let cursor: string | undefined;
  let last: string | null = null;
  do {
    const page = await env.LAKE.list({ prefix, cursor });
    for (const o of page.objects) if (!last || o.key > last) last = o.key;
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return last;
}

/** Treasury par curve (latest vs about a month earlier) and key FRED rates/spreads, from the R2 archive. */
export async function rates(env: Env) {
  const now = Date.now();
  const year = new Date(now).getUTCFullYear();
  let tKey = await latestKey(env, `raw/treasury/${year}/`);
  if (!tKey) tKey = await latestKey(env, `raw/treasury/${year - 1}/`);
  let curve: { asOf: string; prior: string | null; tenors: { tenor: string; now: number; prior: number | null }[] } | null = null;
  if (tKey) {
    const pts = parseTreasuryCsv(await (await env.LAKE.get(tKey))!.text());
    const dates = [...new Set(pts.map((p) => p.obsDate))].sort();
    const asOf = dates[dates.length - 1]!;
    const target = isoDate(Date.parse(asOf) - 30 * DAY);
    const prior = [...dates].reverse().find((d) => d <= target) ?? dates[0] ?? null;
    const at = (d: string | null) => new Map(pts.filter((p) => p.obsDate === d).map((p) => [p.tenor, p.yieldPct]));
    const nowMap = at(asOf), priorMap = at(prior);
    const order = ["1M", "2M", "3M", "4M", "6M", "1Y", "2Y", "3Y", "5Y", "7Y", "10Y", "20Y", "30Y"];
    curve = {
      asOf,
      prior: prior === asOf ? null : prior,
      tenors: order.filter((t) => nowMap.has(t)).map((t) => ({ tenor: t, now: nowMap.get(t)!, prior: priorMap.get(t) ?? null })),
    };
  }

  const series = await Promise.all(
    RATE_SERIES.map(async (id) => {
      const key = await latestKey(env, `raw/fred/daily/${id}/`);
      if (!key) return { id, value: null, change: null, asOf: null };
      const obs = (JSON.parse(await (await env.LAKE.get(key))!.text()) as { obsDate: string; value: number | null }[]).filter((o) => o.value !== null);
      const lastObs = obs[obs.length - 1], first = obs[0];
      return { id, value: lastObs?.value ?? null, change: lastObs && first ? lastObs.value! - first.value! : null, since: first?.obsDate ?? null, asOf: lastObs?.obsDate ?? null };
    }),
  );
  return { curve, series };
}

const CALENDAR_NAME: Record<string, string> = { CPI: "CPI m/m", NFP: "Non-Farm Employment Change", FOMC: "Federal Funds Rate" };

/** The next CPI, NFP and FOMC release, with consensus from the forward calendar archive when it has it. */
export async function nextReleases(env: Env) {
  const now = Date.now();
  const from = isoDate(now - DAY);
  const futureOf = (dates: string[], hour: number, minute: number) =>
    dates.filter((d) => d >= from).map((d) => nyToUtc(d, hour, minute)).filter((t) => t > now).sort((a, b) => a - b)[0] ?? null;

  const fred = env.FRED_API_KEY;
  const [cpi, nfp] = fred
    ? await Promise.all(
        [FRED_RELEASES.CPI, FRED_RELEASES.EMPLOYMENT].map((releaseId) =>
          fetchReleaseDates({ releaseId, apiKey: fred, from, includeFuture: true }).catch(() => [] as string[]),
        ),
      )
    : [[], []];
  const times: Record<string, number | null> = {
    // FRED lists future dates only once BLS loads them; the published BLS schedule fills the gap.
    CPI: futureOf([...(cpi ?? []), ...BLS_CPI_DATES], 8, 30),
    NFP: futureOf([...(nfp ?? []), ...BLS_EMPSIT_DATES], 8, 30),
    FOMC: futureOf([...FOMC_DECISIONS], 14, 0),
  };

  const out = [];
  for (const [release, ts] of Object.entries(times)) {
    if (ts === null) continue;
    // FairEconomy only publishes the current week, so consensus appears a few days before the release.
    const ev = await env.DB.prepare(
      "SELECT forecast, previous, unit, forecast_snapshot_ts FROM events WHERE name = ? AND scheduled_ts_utc BETWEEN ? AND ? ORDER BY scheduled_ts_utc LIMIT 1",
    ).bind(CALENDAR_NAME[release], ts - 3_600_000, ts + 3_600_000).first<{ forecast: number | null; previous: number | null; unit: string | null; forecast_snapshot_ts: number | null }>();
    out.push({ release, ts, forecast: ev?.forecast ?? null, previous: ev?.previous ?? null, unit: ev?.unit ?? null, snapshotTs: ev?.forecast_snapshot_ts ?? null });
  }
  return out.sort((a, b) => a.ts - b.ts);
}

export function isSymbol(s: string | null): s is Symbol {
  return !!s && (SYMBOLS as readonly string[]).includes(s);
}
