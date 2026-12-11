# Module 1 — Returns & volatility

Code: `packages/quant/src/returns.ts`, `stats.ts`, `volatility.ts` · Tests: `packages/quant/test/{stats,volatility}.test.ts`

## 1. Returns
Prices are not comparable across assets or time; returns are.

- **Simple return** `R_t = P_t / P_{t-1} − 1`. A portfolio's return is the weighted sum of its assets' simple returns.
- **Log return** `r_t = ln(P_t / P_{t-1})`. Log returns **add over time**: `ln(P_n/P_0) = Σ r_t`. That is why statistics (means, variances, regressions) are done on log returns.
- For small moves `r ≈ R` (Taylor: `ln(1+R) = R − R²/2 + …`). They diverge in big moves: −50% simple is −69.3% log.

## 2. Moments: describing the distribution
| Moment | Formula (population) | What it says about returns |
|---|---|---|
| mean μ | Σx/n | drift, tiny at daily horizons (~0.03%/day for SPY) |
| variance σ² | Σ(x−μ)²/n | risk; *sample* variance divides by n−1 (Bessel's correction, because μ was estimated from the same data) |
| skewness | m₃/m₂^{3/2} | equities: **negative** (crashes are bigger than rallies) |
| excess kurtosis | m₄/m₂² − 3 | equities: **3 to 10+** ("fat tails"; a normal is 0) |

**Why it matters:** under a normal model a −5σ day should happen once in roughly 14,000 years. SPY has had several in your lifetime. Every risk number in MERIDIAN is reported with this caveat, and non-parametric tools (bootstrap, ranks) are preferred.

## 3. Volatility
Volatility = standard deviation of returns. Variance adds across independent periods, so **σ grows with √time**:

`σ_annual = σ_daily · √252` (252 ≈ trading days a year). A 1% daily vol ≈ 15.9% annual.

Estimators in `volatility.ts`:
- **Close-to-close:** sample stdev of log returns. Simple, but uses one number per day.
- **Realized vol:** `RV = √(Σ r_i²)`, used over intraday windows (e.g. 30 minutes after CPI), where the mean is ~0.
- **EWMA (RiskMetrics):** `σ²_t = λσ²_{t−1} + (1−λ) r²_{t−1}`, λ = 0.94. It reacts fast to shocks. **Volatility clusters**: calm follows calm and storms follow storms, which is the whole idea behind GARCH (Phase 8).
- **Parkinson:** `σ² = (1/(4 ln 2)) · (ln(H/L))²`. It uses the intraday range and is ~5× more statistically efficient than close-to-close, but misses overnight gaps. (Note: the brief's PDF dropped the `ln`; the code has it.)
- **ATR** (Module 2) is the practical cousin: average daily range in *price* units.

The test `volatility.test.ts` simulates a GBM with true σ = 20% and checks that both estimators recover it. Parkinson comes out slightly low because a discretely sampled path misses the true max and min, which is a real bias with 1-minute bars too.

## 4. Correlation preview
`ρ = Cov(x,y) / (σ_x σ_y)`, in [−1, 1], measuring *linear* co-movement. Spearman = Pearson on ranks, so it is robust to outliers. **Always correlate returns or changes, never price levels** (Module 3: spurious regression).

## Exercise
1. SPY closes 600 → 606 → 594. Compute the simple and log returns, then check that the log returns sum to `ln(594/600)`.
2. If daily vol is 1.2%, what is the expected magnitude of a 1-week (5-day) move at 1σ? (Answer: 1.2%·√5 ≈ 2.7%.)
3. Run `pnpm test` and read `stats.test.ts`: why does `excessKurtosis([1,2,3,4,5])` equal −1.3?

**Terms:** simple vs log return, drift, variance, standard deviation, annualization, skew, kurtosis, fat tails, realized vol, implied vol (from options; not in the free stack), volatility clustering, EWMA.
