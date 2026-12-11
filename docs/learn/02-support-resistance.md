# Module 2 — Indicators & algorithmic support/resistance

Code: `packages/quant/src/indicators.ts`, `levels.ts` · Tests: `indicators.test.ts`, `levels.test.ts` · Try it: `pnpm levels --symbol SPY`

## Indicators
Every MERIDIAN indicator is **causal**: `out[i]` uses bars `0..i` only.

- **SMA(n):** plain average of the last n closes. **EMA(n):** `e_t = α x_t + (1−α) e_{t−1}`, α = 2/(n+1). It weights recent data more and lags less.
- **True Range:** `max(H−L, |H−C_prev|, |L−C_prev|)`, the range including overnight gaps. **ATR (Wilder, 14):** smoothed TR with `s_t = (s_{t−1}(n−1) + TR_t)/n` (an EMA with α = 1/n). ATR is MERIDIAN's universal **distance unit**. "Near a level" means within 0.25 ATR, so the same rule works in calm and wild markets and for $40 and $600 ETFs.
- **RSI (Wilder):** `RS = avg gain / avg loss`, `RSI = 100 − 100/(1+RS)`. The test reproduces the published StockCharts example (70.53, 66.32, 66.55).
- **Bollinger:** SMA ± k·σ (population). **VWAP:** `Σ(typical price × volume)/Σ volume`, the average price paid, which institutions benchmark against.

## Support & resistance as a *statistical* object
Traders draw lines where price "turned before". MERIDIAN makes that precise and then tests whether it means anything.

1. **Swing pivots** (`findPivots`). Bar i is a pivot high if its high beats the w bars on each side.
   ⚠️ **Look-ahead trap:** you only *know* a pivot after w more bars have printed. `findPivots(…, to)` returns only pivots with `i + w ≤ to`. The test "does not report a pivot before w bars have printed" guards this.
2. **Prominence filter.** Keep pivots whose surrounding move is ≥ 1 ATR. Tiny wiggles are noise.
3. **Clustering.** Sort pivot prices and merge neighbours within 0.5 ATR (single-linkage). A level touched three times becomes one level with `touches = 3`.
4. **Kernel density (KDE).** Where did trading concentrate?
   `f̂(p) = Σ wᵢ K((p − pᵢ)/h) / (h Σ wᵢ)`, Gaussian K, weights = volume, bandwidth h = 0.5 ATR.
   Small h gives spiky, over-fit levels; large h gives one blob. Bandwidth choice is the classic **bias–variance trade-off**.
   **Volume profile** is the histogram version, and its tallest bin is the **point of control (POC)**.
5. **Score.** `strength = ln(1 + touches) · (0.5 + 0.5 · density) · 0.5^(age / halfLife)`. Diminishing returns on touches, a bonus for heavy trading, decay for stale levels. These weights are **hypotheses**, not truths. Module 5 is where they get tested.

## Why might levels work at all?
- **Order clustering:** stops and limit orders pile up at obvious prices and round numbers.
- **Anchoring and reflexivity:** many people watch the same lines.
- **Or not at all:** in a random walk, any line "holds" about as often as any other. Module 5 tests this directly, and on synthetic random walks MERIDIAN's levels show **no edge** (mean −0.1 pts over 6 paths). That is the correct answer.

## Exercise
1. In `levels.test.ts`, change `minProminenceATR` from 2 to 0.1. What happens to the number of levels, and why?
2. Why does `evaluateLevels` use `ATR[j−1]` rather than `ATR[j]` on the touch bar?

**Terms:** swing high/low, pivot, prominence, support, resistance, breakout, retest, round number, VWAP, volume profile, POC, KDE, bandwidth.
