# Module 5 — Backtesting & statistical evidence

Code: `packages/quant/src/levelEval.ts`, `stats.ts`, `metrics.ts`, `apps/backtest/src/experiment.ts` · Run: `pnpm backtest --synthetic`, `pnpm backtest --symbol SPY`

## The question
"Do MERIDIAN's levels hold more often than chance?" turns into a measurable experiment:

1. **Walk forward.** Every 5 bars, compute levels from data ≤ t, then freeze them and test them on bars t+1…t+5. Never shuffle time.
2. **Event definition (fixed *before* looking at results, i.e. pre-registered):**
   - *approach:* a bar comes within 0.25 ATR of a level, and the previous bar was clear of the band
   - *bounce:* a close 1 ATR away on the defended side; *break:* a close 0.5 ATR through (checked first, conservatively); *timeout:* neither within 20 bars
   - bounce rate = bounces / (bounces + breaks)
3. **Null hypothesis.** Draw the **same number of random lines** uniformly within the same lookback range, apply the identical rules, and average over 20 seeds.

**Why a null is essential:** the raw bounce rate means nothing by itself. The thresholds (+1 ATR vs −0.5 ATR from a point 0.25 ATR above the line) already set a base rate near 50% for *any* line. Only **detected − random** (the *edge*) is evidence.

## The tests
- **Two-proportion z-test:** `z = (p₁ − p₂)/√(p̄(1−p̄)(1/n₁ + 1/n₂))`. The p-value is the probability of a gap this large if both came from the same rate.
- **Block bootstrap CI:** resample *blocks* of 10 consecutive outcomes. Touches cluster in time (the same week, the same level), so they are **not independent**. An i.i.d. bootstrap or z-test would be overconfident. The block version keeps that dependence.
- **Binomial test** (`binomialTestGreater`): the exact test against a known p₀.

## The canary: a random walk must show nothing
A GBM has no memory, so no level method can beat random lines on it. `pnpm backtest --synthetic` on 6 paths of 2,500 days:

| path | detected | random | edge | p |
|---|---|---|---|---|
| 1 | 45.3% | 49.2% | −3.9 | 0.10 |
| 2 | 46.9% | 46.5% | +0.4 | 0.87 |
| 3 | 49.1% | 49.1% | 0.0 | 0.99 |
| 4 | 51.2% | 49.7% | +1.5 | 0.53 |
| 5 | 48.6% | 47.0% | +1.6 | 0.48 |
| 6 | 45.8% | 46.1% | −0.3 | 0.90 |

Mean edge **−0.11 pts**, no p < 0.05. If you ever change the code and the canary shows a consistent positive edge, **you leaked the future**. It is also a CI test (`apps/backtest/test/experiment.test.ts`).

## Biases that kill backtests
| Bias | What it is | MERIDIAN's guard |
|---|---|---|
| Look-ahead | using data not yet known | pivot confirmation lag, ATR[j−1], frozen levels, ALFRED vintages, synthetic canary |
| Survivorship | testing only assets that still exist | broad index ETFs (minor here); note it in the paper |
| Data snooping / multiple testing | try 100 parameter sets and report the best | pre-registered defaults; log every run in `runs`; **deflated Sharpe** and Bonferroni/Holm when comparing variants |
| Overfitting | parameters tuned to noise | walk-forward and out-of-sample only; **purged CV with embargo** when labels overlap |
| Costs ignored | spread, slippage, fees | added when levels become trading rules (Phase 7) |

## Metrics you will use later
- **Sharpe** `= (μ − r_f)/σ · √252`; **Sortino** penalizes only downside; **max drawdown** is the worst peak-to-trough loss.
- **Brier score** `= mean (p − outcome)²` for probability forecasts (0 is perfect, 0.25 is a coin flip). Pair it with a **calibration plot**: of all the times the model said 70%, did ~70% happen? This is how the AI tier will be graded.

## Exercise
1. Run `pnpm backtest --synthetic --seeds 20`. How many of the 20 paths show p < 0.05? (Expect ~1, the false-positive rate.)
2. Once you have Alpaca keys: `pnpm backfill --bars`, then `pnpm backtest --symbol SPY`. Is the edge real, and is the CI clear of the random rate?
