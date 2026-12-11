/** pnpm levels --symbol SPY : today's strongest support/resistance from the local lake. */
import { atr, detectLevels } from "@meridian/quant";
import { readBars } from "@meridian/lake";
import { LAKE, args } from "./env.js";

const sym = String(args().symbol ?? "SPY");
const bars = await readBars(LAKE, "1d", sym);
const last = bars.length - 1;
const a = atr(bars)[last]!;
console.log(`${sym} close ${bars[last]!.c.toFixed(2)} on ${new Date(bars[last]!.t).toISOString().slice(0, 10)}, ATR(14) ${a.toFixed(2)}`);
for (const l of detectLevels(bars, last, a).sort((x, y) => y.price - x.price)) {
  const dist = (l.price - bars[last]!.c) / a;
  console.log(`${l.kind.padEnd(10)} ${l.price.toFixed(2).padStart(9)}  ${dist >= 0 ? "+" : ""}${dist.toFixed(1)} ATR  touches ${l.touches}  density ${l.density.toFixed(2)}  strength ${l.strength.toFixed(2)}`);
}
