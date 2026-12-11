/**
 * Phase 0 "start the clocks" archivers. Each one stores the raw payload in R2 (so nothing is
 * lost if a parser is wrong) and logs the run in D1.
 */
import { FRED_SERIES, fetchFairEconomy, fetchFred, fetchTreasuryYear, parseFairEconomy } from "@meridian/data";

const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[:.]/g, "-");

async function log(env: Env, job: string, now: number, ok: boolean, detail: string, r2Key: string | null) {
  await env.DB.prepare("INSERT INTO archive_log (job, ts_utc, ok, detail, r2_key) VALUES (?, ?, ?, ?, ?)")
    .bind(job, now, ok ? 1 : 0, detail.slice(0, 500), r2Key)
    .run();
}

async function guarded(env: Env, job: string, now: number, fn: () => Promise<{ detail: string; key: string | null }>) {
  try {
    const r = await fn();
    await log(env, job, now, true, r.detail, r.key);
    return r;
  } catch (e) {
    await log(env, job, now, false, e instanceof Error ? e.message : String(e), null);
    throw e;
  }
}

/**
 * Snapshot this week's calendar from the Worker itself. The feed rate-limits Cloudflare's shared
 * egress (HTTP 429), so in practice snapshots arrive via POST /admin/ingest/calendar from an
 * off-Cloudflare fetcher (`pnpm push:calendar`). This cron stays as a free first attempt.
 */
export function archiveCalendar(env: Env, now = Date.now()) {
  return guarded(env, "faireconomy", now, async () => {
    const { raw } = await fetchFairEconomy();
    return ingestCalendar(env, raw, now, "worker");
  });
}

/** Store a raw calendar payload fetched elsewhere (validated by the same parser). */
export function ingestCalendarPush(env: Env, raw: string, now = Date.now()) {
  return guarded(env, "faireconomy-push", now, () => ingestCalendar(env, raw, now, "push"));
}

/** Raw JSON to R2; upsert tracked events; record forecast changes in forecast_snapshots. */
async function ingestCalendar(env: Env, raw: string, now: number, via: string) {
  const events = parseFairEconomy(raw); // throws on malformed input before anything is written
  const key = `raw/faireconomy/${isoDate(now)}/${stamp(now)}.json`;
  await env.LAKE.put(key, raw, { httpMetadata: { contentType: "application/json" }, customMetadata: { snapshot_ts: String(now), via } });

  const countries = new Set(env.TRACKED_COUNTRIES.split(","));
  const tracked = events.filter((e) => countries.has(e.country));
  const stmts = tracked.flatMap((e) => [
    env.DB.prepare(
      `INSERT INTO events (event_id, name, country, scheduled_ts_utc, importance, unit, forecast, previous, forecast_snapshot_ts, source, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'faireconomy', ?9)
       ON CONFLICT (event_id) DO UPDATE SET importance = ?5, unit = ?6, forecast = ?7, previous = ?8, forecast_snapshot_ts = ?9, updated_at = ?9`,
    ).bind(e.eventId, e.name, e.country, e.scheduledUtc, e.importance, e.unit, e.forecast, e.previous, now),
    // Only record a snapshot when the forecast or previous value changed since the last one.
    env.DB.prepare(
      `INSERT INTO forecast_snapshots (event_id, snapshot_ts, forecast, forecast_raw, previous, previous_raw)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6
       WHERE NOT EXISTS (
         SELECT 1 FROM forecast_snapshots s
         WHERE s.event_id = ?1 AND s.forecast_raw IS ?4 AND s.previous_raw IS ?6
           AND s.snapshot_ts = (SELECT max(snapshot_ts) FROM forecast_snapshots WHERE event_id = ?1))`,
    ).bind(e.eventId, now, e.forecast, e.forecastRaw, e.previous, e.previousRaw),
  ]);
  if (stmts.length) await env.DB.batch(stmts);
  return { detail: `${events.length} events, ${tracked.length} tracked (via ${via})`, key };
}

/** Today's Treasury par curve file for the current year (raw CSV). */
export function archiveTreasury(env: Env, now = Date.now()) {
  return guarded(env, "treasury", now, async () => {
    const year = new Date(now).getUTCFullYear();
    const { raw, points } = await fetchTreasuryYear(year);
    const key = `raw/treasury/${year}/${isoDate(now)}.csv`;
    await env.LAKE.put(key, raw, { httpMetadata: { contentType: "text/csv" } });
    return { detail: `${points.length} points, latest ${points[0]?.obsDate ?? "n/a"}`, key };
  });
}

/**
 * FRED: store today's view of each series. Over time these daily files form our own vintage
 * archive. With `full`, pull complete history (run once: ICE BofA spreads only keep 3 years on FRED).
 */
export function archiveFred(env: Env, now = Date.now(), full = false) {
  return guarded(env, full ? "fred-full" : "fred", now, async () => {
    if (!env.FRED_API_KEY) throw new Error("FRED_API_KEY secret not set");
    const start = full ? "1990-01-01" : isoDate(now - 30 * 86_400_000);
    let n = 0;
    for (const seriesId of FRED_SERIES) {
      const obs = await fetchFred({ seriesId, apiKey: env.FRED_API_KEY, observationStart: start });
      await env.LAKE.put(`raw/fred/${full ? "full" : "daily"}/${seriesId}/${isoDate(now)}.json`, JSON.stringify(obs));
      n += obs.length;
    }
    return { detail: `${FRED_SERIES.length} series, ${n} obs`, key: `raw/fred/${full ? "full" : "daily"}/` };
  });
}
