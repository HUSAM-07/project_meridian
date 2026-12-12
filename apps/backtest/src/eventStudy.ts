/**
 * pnpm eventstudy — R2: CPI & payrolls event study (pre-registered in docs/paper/results-log.md).
 *
 * For each headline release: real-time AR(1) surprise, 1-minute reaction windows on SPY/QQQ/IWM/TLT,
 * and the same clock windows on 10 quiet control days. Writes data/reports/eventstudy.{json,md}.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { nyDate, nyToUtc } from "@meridian/data";
import { query, sqlStr } from "@meridian/lake";
import {
  ar1Expectation,
  logRetBetween,
  mean,
  ols,
  realizedVolBetween,
  spearmanTest,
  surprise,
  tTest,
  winsorize,
  type Bar,
} from "@meridian/quant";
import { LAKE, REPORTS, args } from "./env.js";

const a = args();
const SYMBOLS = String(a.symbols ?? "SPY,QQQ,IWM,TLT").split(",");
const START = String(a.from ?? "2016-01-01");
const AR_WINDOW = 36;
const N_CONTROL = 10;
const M = 60_000;
const BP = 1e4; // log return -> basis points

interface Release { release: string; release_date: string; release_ts_utc: number; actual: number }

// ── 1. Releases and surprises ───────────────────────────────────────────────
const relRows = await query<Record<string, string | number>>(
  `SELECT release, release_date::VARCHAR AS release_date, release_ts_utc::DOUBLE AS release_ts_utc, actual
   FROM read_parquet(${sqlStr(join(LAKE, "macro_releases", "*", "data.parquet"))}, hive_partitioning = false, union_by_name = true)
   ORDER BY release, release_date`,
);
const all: Release[] = relRows.map((r) => ({
  release: String(r.release),
  release_date: String(r.release_date),
  release_ts_utc: Number(r.release_ts_utc),
  actual: Number(r.actual),
}));
const busyDates = new Set(all.map((r) => r.release_date)); // CPI, NFP and FOMC days are never controls

interface Event extends Release { expected: number; sigma: number; S: number }
const events: Event[] = [];
for (const kind of ["CPI", "NFP"]) {
  const rs = all.filter((r) => r.release === kind);
  const vals = rs.map((r) => r.actual);
  rs.forEach((r, i) => {
    if (r.release_date < START) return;
    const e = ar1Expectation(vals, i, AR_WINDOW);
    if (!e) return;
    events.push({ ...r, expected: e.expected, sigma: e.sigma, S: surprise(r.actual, e.expected, e.sigma) });
  });
}

// ── 2. Control days: 10 nearest prior weekdays that are not release days ────
const addDays = (ymd: string, n: number) => new Date(Date.parse(ymd) + n * 86_400_000).toISOString().slice(0, 10);
const isWeekday = (ymd: string) => ![0, 6].includes(new Date(ymd).getUTCDay());
function controlCandidates(ymd: string, k: number): string[] {
  const out: string[] = [];
  for (let d = addDays(ymd, -1); out.length < k; d = addDays(d, -1)) if (isWeekday(d) && !busyDates.has(d)) out.push(d);
  return out;
}
// Ask for extra candidates so holidays (no bars) can be skipped.
const controlsFor = new Map(events.map((e) => [e.release_date, controlCandidates(e.release_date, N_CONTROL + 5)]));

// ── 3. Load only the minutes we need (event day, next 3 days, control days) ──
const days = new Set<string>();
for (const e of events) {
  for (let k = 0; k <= 4; k++) days.add(addDays(e.release_date, k));
  for (const d of controlsFor.get(e.release_date)!) days.add(d);
}
// Each NY day: 04:00 → 20:00 ET covers pre-market through after-hours.
const ranges = [...days].map((d) => `(${nyToUtc(d, 4, 0)}, ${nyToUtc(d, 20, 0)})`).join(",");

async function loadBars(symbol: string): Promise<Bar[]> {
  const rows = await query<Record<string, number>>(
    `WITH r(a, b) AS (VALUES ${ranges})
     SELECT x.t::DOUBLE t, x.o, x.h, x.l, x.c, x.v::DOUBLE v
     FROM read_parquet(${sqlStr(join(LAKE, "bars_1m", `symbol=${symbol}`, "*", "data.parquet"))}, hive_partitioning = false) x
     JOIN r ON x.t >= r.a AND x.t < r.b ORDER BY x.t`,
  );
  return rows.map((r) => ({ t: +r.t!, o: +r.o!, h: +r.h!, l: +r.l!, c: +r.c!, v: +r.v! }));
}

// ── 4. Measure every event × symbol ─────────────────────────────────────────
const HORIZONS = { r1m: 1, r5m: 5, r30m: 30 } as const;
const DECAY_BUCKETS = 24; // 24 × 5 min = two hours after the release

interface Row {
  release: string; date: string; symbol: string; S: number; actual: number; expected: number;
  pre: number; r1m: number; r5m: number; r30m: number; rClose: number; rNext: number;
  rv30: number; rv30Ctrl: number; rvPre: number; rvPreCtrl: number; decay: number[]; decayCtrl: number[];
}
const rows: Row[] = [];
const tradingDays = (bars: Bar[]) => new Set(bars.map((b) => nyDate(b.t)));

for (const symbol of SYMBOLS) {
  const bars = await loadBars(symbol);
  const haveDay = tradingDays(bars);
  for (const e of events) {
    const T = e.release_ts_utc;
    if (!haveDay.has(e.release_date)) continue;
    const ctrl = controlsFor.get(e.release_date)!.filter((d) => haveDay.has(d)).slice(0, N_CONTROL);
    if (ctrl.length < 5) continue;
    const ctrlT = ctrl.map((d) => nyToUtc(d, 8, 30)); // same clock time on quiet days
    const nextDay = [1, 2, 3, 4].map((k) => addDays(e.release_date, k)).find((d) => haveDay.has(d));
    const rvCtrl = (from: number, to: number) => mean(ctrlT.map((c) => realizedVolBetween(bars, c + from, c + to)).filter(Number.isFinite));

    const row: Row = {
      release: e.release, date: e.release_date, symbol, S: e.S, actual: e.actual, expected: e.expected,
      pre: logRetBetween(bars, T - 30 * M, T) * BP,
      r1m: logRetBetween(bars, T, T + HORIZONS.r1m * M) * BP,
      r5m: logRetBetween(bars, T, T + HORIZONS.r5m * M) * BP,
      r30m: logRetBetween(bars, T, T + HORIZONS.r30m * M) * BP,
      rClose: logRetBetween(bars, T, nyToUtc(e.release_date, 16, 0)) * BP,
      rNext: nextDay ? logRetBetween(bars, T, nyToUtc(nextDay, 16, 0)) * BP : NaN,
      rv30: realizedVolBetween(bars, T, T + 30 * M) * BP,
      rv30Ctrl: rvCtrl(0, 30 * M) * BP,
      rvPre: realizedVolBetween(bars, T - 30 * M, T) * BP,
      rvPreCtrl: rvCtrl(-30 * M, 0) * BP,
      decay: Array.from({ length: DECAY_BUCKETS }, (_, k) => realizedVolBetween(bars, T + k * 5 * M, T + (k + 1) * 5 * M) * BP),
      decayCtrl: Array.from({ length: DECAY_BUCKETS }, (_, k) => rvCtrl(k * 5 * M, (k + 1) * 5 * M) * BP),
    };
    rows.push(row);
  }
  console.log(`${symbol}: ${bars.length.toLocaleString()} minutes loaded, ${rows.filter((r) => r.symbol === symbol).length} events measured`);
}

// ── 5. Tests ────────────────────────────────────────────────────────────────
const fin = (...xs: number[]) => xs.every(Number.isFinite);
const COVID = (d: string) => d >= "2020-03-01" && d <= "2020-12-31";

function directionTest(rs: Row[], key: "r1m" | "r5m" | "r30m" | "rClose" | "rNext", opts: { exCovid?: boolean; winsor?: number } = {}) {
  const sample = rs.filter((r) => fin(r.S, r[key]) && !(opts.exCovid && COVID(r.date)));
  const x = sample.map((r) => (opts.winsor ? winsorize(r.S, opts.winsor) : r.S));
  const y = sample.map((r) => r[key]);
  if (sample.length < 10) return null;
  const fit = ols(x.map((v) => [v]), y);
  const sp = spearmanTest(x, y);
  return { n: sample.length, betaBpPerSigma: fit.beta[1]!, t: fit.t[1]!, p: fit.p[1]!, r2: fit.r2, rho: sp.rho, rhoP: sp.p };
}

function volTest(rs: Row[]) {
  const s = rs.filter((r) => fin(r.rv30, r.rv30Ctrl) && r.rv30 > 0 && r.rv30Ctrl > 0);
  const logRatios = s.map((r) => Math.log(r.rv30 / r.rv30Ctrl));
  const t = tTest(logRatios);
  return { n: s.length, ratioOfMeans: mean(s.map((r) => r.rv30)) / mean(s.map((r) => r.rv30Ctrl)), medianStyleRatio: Math.exp(mean(logRatios)), t: t.statistic, p: t.pValue };
}

function decayCurve(rs: Row[]) {
  return Array.from({ length: DECAY_BUCKETS }, (_, k) => {
    const s = rs.filter((r) => fin(r.decay[k]!, r.decayCtrl[k]!) && r.decayCtrl[k]! > 0);
    return mean(s.map((r) => r.decay[k]!)) / mean(s.map((r) => r.decayCtrl[k]!));
  });
}

const results: Record<string, unknown> = {};
const md: string[] = [];
const f = (x: number, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : "—");
const pf = (p: number) => (p < 0.001 ? "<0.001" : p.toFixed(3));

for (const kind of ["CPI", "NFP"]) {
  const evs = events.filter((e) => e.release === kind);
  md.push(`\n### ${kind}: ${evs.length} releases (${evs[0]?.release_date} → ${evs.at(-1)?.release_date})`);
  md.push(`Surprise model: AR(1) on the trailing ${AR_WINDOW} first releases; mean |S| = ${f(mean(evs.map((e) => Math.abs(e.S))))}.\n`);
  md.push("| ETF | n | β r(T→T+5m), bp per 1σ | t | p | Spearman ρ (p) | ex-COVID β (p) | winsorized β (p) | RV30 ratio vs control | p (log ratio) | RV < 1.5× after |");
  md.push("|---|---|---|---|---|---|---|---|---|---|---|");
  for (const symbol of SYMBOLS) {
    const rs = rows.filter((r) => r.release === kind && r.symbol === symbol);
    const h1 = directionTest(rs, "r5m");
    const h1x = directionTest(rs, "r5m", { exCovid: true });
    const h1w = directionTest(rs, "r5m", { winsor: 4 });
    const horizons = Object.fromEntries((["r1m", "r5m", "r30m", "rClose", "rNext"] as const).map((k) => [k, directionTest(rs, k)]));
    const h2 = volTest(rs);
    const curve = decayCurve(rs);
    const halfLife = curve.findIndex((c) => c < 1.5);
    results[`${kind}:${symbol}`] = { h1, h1ExCovid: h1x, h1Winsor: h1w, horizons, h2, decayRatio: curve };
    md.push(
      `| ${symbol} | ${h1?.n ?? 0} | ${f(h1?.betaBpPerSigma ?? NaN)} | ${f(h1?.t ?? NaN)} | ${pf(h1?.p ?? NaN)} | ${f(h1?.rho ?? NaN)} (${pf(h1?.rhoP ?? NaN)}) | ${f(h1x?.betaBpPerSigma ?? NaN)} (${pf(h1x?.p ?? NaN)}) | ${f(h1w?.betaBpPerSigma ?? NaN)} (${pf(h1w?.p ?? NaN)}) | ${f(h2.ratioOfMeans)}× | ${pf(h2.p)} | ${halfLife < 0 ? ">120" : (halfLife + 1) * 5} min |`,
    );
  }
  md.push("\nβ across horizons (bp per 1σ surprise, p in brackets):\n");
  md.push("| ETF | T+1m | T+5m | T+30m | close | next close |");
  md.push("|---|---|---|---|---|---|");
  for (const symbol of SYMBOLS) {
    const h = (results[`${kind}:${symbol}`] as { horizons: Record<string, ReturnType<typeof directionTest>> }).horizons;
    md.push(`| ${symbol} | ${["r1m", "r5m", "r30m", "rClose", "rNext"].map((k) => `${f(h[k]?.betaBpPerSigma ?? NaN)} (${pf(h[k]?.p ?? NaN)})`).join(" | ")} |`);
  }
}

const spyCpiDecay = (results["CPI:SPY"] as { decayRatio: number[] } | undefined)?.decayRatio ?? [];
md.push("\n**SPY 5-minute RV ratio vs control after CPI (first 60 min):** " + spyCpiDecay.slice(0, 12).map((x) => f(x, 1)).join(", "));

mkdirSync(REPORTS, { recursive: true });
writeFileSync(join(REPORTS, "eventstudy.json"), JSON.stringify({ generated: new Date().toISOString(), events, results, rows }, null, 1));
writeFileSync(join(REPORTS, "eventstudy.md"), `# R2 event study\n${md.join("\n")}\n`);
console.log(md.join("\n"));
console.log(`\nreport -> data/reports/eventstudy.{json,md}`);
