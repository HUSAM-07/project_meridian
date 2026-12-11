/**
 *   pnpm backtest --synthetic [--seeds 10]     random-walk canary: edge must be ~0
 *   pnpm backtest --symbol SPY                 real data from the local lake (run backfill first)
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gbmBars, mulberry32 } from "@meridian/quant";
import { readBars } from "@meridian/lake";
import { LAKE, REPORTS, args } from "./env.js";
import { formatResult, runExperiment } from "./experiment.js";

const a = args();
await mkdir(REPORTS, { recursive: true });

if (a.synthetic) {
  const n = Number(a.seeds ?? 10);
  const edges: number[] = [];
  for (let s = 0; s < n; s++) {
    const bars = gbmBars({ rng: mulberry32(s + 1), days: 2500 });
    const r = runExperiment(bars);
    edges.push(r.edge);
    console.log(formatResult(`GBM path #${s + 1}`, r));
  }
  const avg = edges.reduce((x, y) => x + y, 0) / n;
  console.log(`\nMean edge across ${n} random-walk paths: ${(100 * avg).toFixed(2)} pts (should be ≈ 0; a clear positive edge means look-ahead).`);
  await writeFile(join(REPORTS, "synthetic.json"), JSON.stringify({ edges, mean: avg }, null, 2));
} else if (typeof a.symbol === "string") {
  const bars = await readBars(LAKE, "1d", a.symbol);
  const r = runExperiment(bars);
  console.log(formatResult(a.symbol, r));
  const out = join(REPORTS, `levels-${a.symbol}.json`);
  await writeFile(out, JSON.stringify(r, null, 2));
  console.log(`report -> ${out}`);
} else console.log("Usage: pnpm backtest --synthetic | --symbol SPY");
