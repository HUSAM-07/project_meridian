/**
 * pnpm export:research — distil data/reports/eventstudy.json (local, gitignored) into the small
 * public summary the dashboard reads: volatility decay per release and ETF, the in-sample
 * surprise betas, and the recent release history. Run after `pnpm eventstudy`.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { REPORTS, ROOT } from "./env.js";

interface Fit { n: number; betaBpPerSigma: number; p: number }
interface Result { h1: Fit; horizons: Record<string, Fit>; h2: { n: number; ratioOfMeans: number; p: number }; decayRatio: number[] }
interface Row { release: string; date: string; symbol: string; S: number; actual: number; expected: number; r5m: number; rv30: number; rv30Ctrl: number }
interface Study { generated: string; results: Record<string, Result>; rows: Row[] }

const study = JSON.parse(readFileSync(resolve(REPORTS, "eventstudy.json"), "utf8")) as Study;
const r2 = (x: number) => Math.round(x * 100) / 100;

const studies = Object.entries(study.results).map(([key, r]) => {
  const [release, symbol] = key.split(":");
  return {
    release,
    symbol,
    n: r.h2.n,
    volRatio30m: r2(r.h2.ratioOfMeans),
    // Ratio of event-day to control-day realized vol, per 5-minute bucket after the release.
    decay: r.decayRatio.map((x, i) => ({ minute: (i + 1) * 5, ratio: r2(x) })),
    beta5m: { bpPerSigma: r2(r.horizons.r5m!.betaBpPerSigma), p: Number(r.horizons.r5m!.p.toPrecision(2)) },
    betaClose: { bpPerSigma: r2(r.horizons.rClose!.betaBpPerSigma), p: Number(r.horizons.rClose!.p.toPrecision(2)) },
  };
});

// One line per release, with each ETF's first-5-minute move and 30-minute vol ratio.
const byEvent = new Map<string, { release: string; date: string; actual: number; expected: number; S: number; etf: Record<string, { r5m: number; volRatio: number | null }> }>();
for (const row of study.rows) {
  const k = `${row.release}|${row.date}`;
  const e = byEvent.get(k) ?? { release: row.release, date: row.date, actual: row.actual, expected: r2(row.expected), S: r2(row.S), etf: {} };
  e.etf[row.symbol] = { r5m: r2(row.r5m), volRatio: row.rv30Ctrl > 0 ? r2(row.rv30 / row.rv30Ctrl) : null };
  byEvent.set(k, e);
}
const history = [...byEvent.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 36);

const out = {
  generated: study.generated,
  method: "AR(1) expectation on point-in-time first releases; surprise S in residual σ; vol vs 10 non-event control days",
  studies,
  history,
};
const dir = resolve(ROOT, "apps/web/public");
mkdirSync(dir, { recursive: true });
writeFileSync(resolve(dir, "research.json"), JSON.stringify(out));
console.log(`research.json: ${studies.length} studies, ${history.length} releases`);
