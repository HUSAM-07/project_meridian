/**
 * Backfill the local lake.
 *   pnpm backfill --bars [--symbols SPY,QQQ,IWM,TLT] [--from 2016-01-01]   (needs Alpaca keys)
 *   pnpm backfill --rates [--from-year 2016]                               (Treasury: no key; FRED: needs key)
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { FRED_SERIES, fetchAlpacaBars, fetchFred, fetchTreasuryYear } from "@meridian/data";
import { writeBars, writeParquet } from "@meridian/lake";
import { LAKE, args, requireEnv } from "./env.js";

// Lake columns follow the snake_case schema in docs/ARCHITECTURE.md (shared with R2 / Basin).

const a = args();

if (a.bars) {
  const symbols = String(a.symbols ?? "SPY,QQQ,IWM,TLT").split(",");
  const auth = { keyId: requireEnv("ALPACA_KEY_ID"), secretKey: requireEnv("ALPACA_SECRET_KEY") };
  for (const symbol of symbols) {
    // Exclude today's bar until well after the close (22:00 UTC covers 4pm ET in both EST and EDT):
    // an in-progress daily bar would masquerade as a finished one.
    const now = new Date();
    const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const end = now.getUTCHours() >= 22 ? undefined : new Date(todayUtc - 1).toISOString();
    const bars = await fetchAlpacaBars({ symbol, timeframe: "1Day", start: String(a.from ?? "2016-01-01"), ...(end ? { end } : {}), auth });
    const path = await writeBars(LAKE, "1d", symbol, bars);
    console.log(`${symbol}: ${bars.length} daily bars -> ${path}`);
  }
}

if (a.minute) {
  // 1-minute bars incl. extended hours, partitioned symbol/year: bars_1m/symbol=SPY/year=2016/data.parquet
  const symbols = String(a.symbols ?? "SPY,QQQ,IWM,TLT").split(",");
  const auth = { keyId: requireEnv("ALPACA_KEY_ID"), secretKey: requireEnv("ALPACA_SECRET_KEY") };
  const fromYear = Number(a["from-year"] ?? 2016);
  const thisYear = new Date().getUTCFullYear();
  for (const symbol of symbols) {
    for (let y = fromYear; y <= thisYear; y++) {
      const path = join(LAKE, "bars_1m", `symbol=${symbol}`, `year=${y}`, "data.parquet");
      if (y < thisYear && existsSync(path) && !a.force) continue; // completed years are immutable
      const end = y < thisYear ? `${y}-12-31T23:59:59Z` : new Date(Date.now() - 20 * 60_000).toISOString();
      const bars = await fetchAlpacaBars({ symbol, timeframe: "1Min", start: `${y}-01-01T00:00:00Z`, end, auth, pageDelayMs: 350 });
      await writeParquet(path, bars);
      console.log(`${symbol} ${y}: ${bars.length} 1-min bars`);
    }
  }
}

if (a.rates) {
  const fromYear = Number(a["from-year"] ?? 2016);
  for (let y = fromYear; y <= new Date().getUTCFullYear(); y++) {
    const { points } = await fetchTreasuryYear(y);
    await writeParquet(join(LAKE, "yield_curve", `year=${y}`, "data.parquet"), points.map((p) => ({ obs_date: p.obsDate, tenor: p.tenor, yield_pct: p.yieldPct, source: "treasury" })));
    console.log(`treasury ${y}: ${points.length} points`);
  }
  if (process.env.FRED_API_KEY) {
    for (const seriesId of FRED_SERIES) {
      // Market-observed series (yields, spreads, breakevens, policy rates) are effectively never
      // revised, so today's values equal what was known at the time. Revisable macro releases
      // (CPI, payrolls) use ALFRED first-release values instead: see Phase 6.
      const obs = await fetchFred({ seriesId, apiKey: process.env.FRED_API_KEY, observationStart: `${fromYear}-01-01` });
      await writeParquet(join(LAKE, "macro_series", `series=${seriesId}`, "data.parquet"), obs.map((o) => ({ series_id: o.seriesId, obs_date: o.obsDate, value: o.value, realtime_start: o.realtimeStart, realtime_end: o.realtimeEnd, source: "fred" })));
      console.log(`fred ${seriesId}: ${obs.length} obs`);
    }
  } else console.log("FRED_API_KEY not set: skipped FRED series.");
}

if (!a.bars && !a.rates && !a.minute) console.log("Usage: pnpm backfill --bars | --minute | --rates");
