/**
 * pnpm predict — R3: walk-forward prediction around CPI/NFP releases (pre-registered in
 * docs/paper/results-log.md). Reads data/reports/eventstudy.json (run `pnpm eventstudy` first).
 * Every model for event i is fitted only on events before i.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { binomialTestGreater, brierScore, logisticRegression, wilsonInterval, winsorize } from "@meridian/quant";
import { REPORTS } from "./env.js";

interface Row {
  release: string; date: string; symbol: string; S: number;
  r1m: number; r5m: number; r30m: number; rClose: number; rv30: number; rv30Ctrl: number; rvPre: number; rvPreCtrl: number;
}
const { rows } = JSON.parse(readFileSync(join(REPORTS, "eventstudy.json"), "utf8")) as { rows: Row[] };
const WARMUP = 36;
const fin = (...xs: number[]) => xs.every(Number.isFinite);

interface Target {
  id: string;
  label: string;
  /** y in {0,1}, or null if the event can't be scored */
  y: (r: Row) => number | null;
  x: (r: Row) => number[];
  include?: (r: Row) => boolean;
}
const TARGETS: Target[] = [
  { id: "V1", label: "RV30 > control", y: (r) => (fin(r.rv30, r.rv30Ctrl) ? +(r.rv30 > r.rv30Ctrl) : null), x: () => [] },
  {
    id: "V2", label: "RV30 > 2× control",
    y: (r) => (fin(r.rv30, r.rv30Ctrl) ? +(r.rv30 > 2 * r.rv30Ctrl) : null),
    x: (r) => [Math.log(r.rvPre / r.rvPreCtrl)],
    include: (r) => fin(Math.log(r.rvPre / r.rvPreCtrl)),
  },
  { id: "D1", label: "sign r(T→T+5m)", y: (r) => (fin(r.r5m) && r.r5m !== 0 ? +(r.r5m > 0) : null), x: (r) => [winsorize(r.S, 4)] },
  { id: "D2", label: "sign r(T+1m→T+5m)", y: (r) => (fin(r.r5m, r.r1m) && r.r5m !== r.r1m ? +(r.r5m - r.r1m > 0) : null), x: (r) => [winsorize(r.S, 4)] },
  {
    id: "D3", label: "sign r(T→T+5m), |S|≥1",
    y: (r) => (fin(r.r5m) && r.r5m !== 0 ? +(r.r5m > 0) : null), x: (r) => [winsorize(r.S, 4)],
    include: (r) => Math.abs(r.S) >= 1,
  },
  // R4: market-implied surprise (first-minute reaction)
  { id: "M1", label: "sign r(T+1m→T+30m) from r(T→T+1m)", y: (r) => (fin(r.r30m, r.r1m) && r.r30m !== r.r1m ? +(r.r30m - r.r1m > 0) : null), x: (r) => [r.r1m] },
  { id: "M2", label: "sign r(T+1m→close) from r(T→T+1m)", y: (r) => (fin(r.rClose, r.r1m) && r.rClose !== r.r1m ? +(r.rClose - r.r1m > 0) : null), x: (r) => [r.r1m] },
];

const CELLS = TARGETS.length * 8;
const ALPHA = 0.05 / CELLS;
interface Cell {
  target: string; release: string; symbol: string; n: number; correct: number; accuracy: number;
  ci: [number, number]; baseline: number; pVsBaseline: number; brier: number; brierBaseline: number; significant: boolean;
}
const cells: Cell[] = [];

for (const t of TARGETS) {
  for (const release of ["CPI", "NFP"]) {
    for (const symbol of [...new Set(rows.map((r) => r.symbol))]) {
      const evs = rows
        .filter((r) => r.release === release && r.symbol === symbol && (t.include?.(r) ?? true))
        .map((r) => ({ r, y: t.y(r), x: t.x(r) }))
        .filter((e): e is { r: Row; y: number; x: number[] } => e.y !== null && e.x.every(Number.isFinite))
        .sort((a, b) => a.r.date.localeCompare(b.r.date));
      // D3 has fewer events; require at least 12 out-of-sample predictions
      const warm = t.id === "D3" ? Math.min(WARMUP, Math.floor(evs.length / 2)) : WARMUP;
      let correct = 0, baseCorrect = 0, n = 0;
      const probs: number[] = [], outcomes: (0 | 1)[] = [], baseProbs: number[] = [];
      let baseRateSum = 0;
      for (let i = warm; i < evs.length; i++) {
        const train = evs.slice(0, i);
        const m = logisticRegression(train.map((e) => e.x), train.map((e) => e.y));
        const p = m.predict(evs[i]!.x);
        const rate = train.reduce((s, e) => s + e.y, 0) / train.length;
        const y = evs[i]!.y;
        correct += +((p >= 0.5 ? 1 : 0) === y);
        baseCorrect += +((rate >= 0.5 ? 1 : 0) === y);
        baseRateSum += Math.max(rate, 1 - rate);
        probs.push(p); baseProbs.push(rate); outcomes.push(y === 1 ? 1 : 0);
        n++;
      }
      if (n < 12) continue;
      // Baseline accuracy: the majority-class rule from the training window, averaged over test events
      const baseline = baseCorrect / n;
      const pv = binomialTestGreater(correct, n, Math.min(0.999, Math.max(baseline, baseRateSum / n))).pValue;
      cells.push({
        target: t.id, release, symbol, n, correct, accuracy: correct / n, ci: wilsonInterval(correct, n),
        baseline, pVsBaseline: pv, brier: brierScore(probs, outcomes), brierBaseline: brierScore(baseProbs, outcomes),
        significant: pv < ALPHA,
      });
    }
  }
}

const pct = (x: number) => `${(100 * x).toFixed(1)}%`;
const md = [
  "| target | release | ETF | n (OOS) | accuracy | 95% CI | baseline | p vs baseline | Brier (model / base) | passes Bonferroni |",
  "|---|---|---|---|---|---|---|---|---|---|",
  ...cells.map((c) =>
    `| ${c.target} ${TARGETS.find((t) => t.id === c.target)!.label} | ${c.release} | ${c.symbol} | ${c.n} | **${pct(c.accuracy)}** | ${pct(c.ci[0])}–${pct(c.ci[1])} | ${pct(c.baseline)} | ${c.pVsBaseline < 0.001 ? "<0.001" : c.pVsBaseline.toFixed(3)} | ${c.brier.toFixed(3)} / ${c.brierBaseline.toFixed(3)} | ${c.significant ? "yes" : "no"} |`),
];
writeFileSync(join(REPORTS, "predict.json"), JSON.stringify({ generated: new Date().toISOString(), alpha: ALPHA, cells }, null, 1));
writeFileSync(join(REPORTS, "predict.md"), `# R3 walk-forward prediction\n\n${md.join("\n")}\n`);
console.log(md.join("\n"));
