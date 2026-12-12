/**
 * pnpm releases — build the macro release table from FRED/ALFRED:
 *   macro_releases/release=CPI|NFP/data.parquet  one row per *headline* release
 *   macro_releases/release=FOMC/data.parquet     decision dates from fomc.ts (excluded from control days)
 *
 * The headline value is taken from the vintage published *on the release date* (point-in-time),
 * so later revisions never leak into the study.
 */
import { join } from "node:path";
import { FOMC_DECISIONS, FRED_RELEASES, fetchFred, fetchReleaseDates, nyToUtc } from "@meridian/data";
import { writeParquet } from "@meridian/lake";
import { LAKE, args, requireEnv } from "./env.js";

const a = args();
const from = String(a.from ?? "2013-01-01");
const only = a.only ? String(a.only) : undefined; // e.g. --only FOMC to skip the slow FRED pulls
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const addDays = (ymd: string, n: number) => new Date(Date.parse(ymd) + n * 86_400_000).toISOString().slice(0, 10);

interface ReleaseRow {
  release: string;
  release_date: string;
  release_ts_utc: number;
  ref_month: string;
  actual: number;
  level: number;
  prev_level: number;
}

const SPECS = [
  // CPI headline: month-over-month % change of the seasonally adjusted index.
  { release: "CPI", releaseId: FRED_RELEASES.CPI, series: "CPIAUCSL", headline: (l: number, p: number) => (l / p - 1) * 100 },
  // Payrolls headline: change in nonfarm payrolls, thousands.
  { release: "NFP", releaseId: FRED_RELEASES.EMPLOYMENT, series: "PAYEMS", headline: (l: number, p: number) => l - p },
];

for (const spec of SPECS.filter((s) => !only || s.release === only)) {
  const apiKey = requireEnv("FRED_API_KEY");
  const dates = await fetchReleaseDates({ releaseId: spec.releaseId, apiKey, from });
  const rows: ReleaseRow[] = [];
  let lastRef = "";
  for (const d of dates) {
    await sleep(550); // FRED allows ~120 requests/min
    const obs = await fetchFred({ seriesId: spec.series, apiKey, observationStart: addDays(d, -200), realtimeStart: d, realtimeEnd: d });
    const vals = obs.filter((o) => o.value !== null);
    const last = vals.at(-1);
    const prev = vals.at(-2);
    if (!last || !prev) continue;
    // Non-headline publication dates (seasonal-factor updates etc.) add no new reference month.
    if (last.obsDate <= lastRef) continue;
    lastRef = last.obsDate;
    rows.push({
      release: spec.release,
      release_date: d,
      release_ts_utc: nyToUtc(d, 8, 30),
      ref_month: last.obsDate,
      actual: spec.headline(last.value!, prev.value!),
      level: last.value!,
      prev_level: prev.value!,
    });
  }
  await writeParquet(join(LAKE, "macro_releases", `release=${spec.release}`, "data.parquet"), rows);
  console.log(`${spec.release}: ${dates.length} publication dates -> ${rows.length} headline releases (${rows[0]?.release_date} .. ${rows.at(-1)?.release_date})`);
}

const fomc = FOMC_DECISIONS.filter((d) => d >= from);
await writeParquet(
  join(LAKE, "macro_releases", "release=FOMC", "data.parquet"),
  fomc.map((d) => ({ release: "FOMC", release_date: d, release_ts_utc: nyToUtc(d, 14, 0) })),
);
console.log(`FOMC: ${fomc.length} dates`);
