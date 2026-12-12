# Results log

Every experiment run that could appear in the paper, including the ones that disappoint. The number of variants tried feeds the multiple-testing correction later.

## R1: S/R levels vs random-level null (daily bars, 2016-01-04 → 2026-12-10), run 2026-12-12
Pre-registered defaults, no tuning: `DEFAULT_LEVEL_PARAMS`, `DEFAULT_EVAL_PARAMS` (touch 0.25 ATR, bounce 1 ATR, break 0.5 ATR, horizon 20, refit 5). Random null: 20 seeds, matched level counts. Data: Alpaca SIP, adjusted.

| ETF | detected bounce rate (n touches) | 95% block-bootstrap CI | random | edge | p |
|---|---|---|---|---|---|
| SPY | 43.7% (501) | 39.7–48.1% | 46.5% | −2.8 | 0.23 |
| QQQ | 47.1% (544) | 43.0–51.1% | 47.2% | −0.1 | 0.96 |
| IWM | 50.9% (560) | 46.8–54.6% | 49.3% | +1.6 | 0.47 |
| TLT | 43.7% (574) | 40.1–47.9% | 44.8% | −1.1 | 0.62 |
| **Pooled** | **46.4% (2,179 resolved)** | | **46.9%** | **−0.5** | **0.63** |

**Finding:** no evidence that detected daily levels hold more often than random lines. This matches the GBM canary (mean edge −0.11 pts) and is consistent with daily index-ETF prices behaving close to a random walk *at this resolution*.

**Variants tried so far:** 1. **Next hypotheses (to pre-register before running):**
- Levels may matter **intraday** (order clustering is a minutes-to-hours effect), using 1-minute bars.
- **Conditioning:** high-volume (KDE density top tercile) or round-number levels only.
- The outcome may be **volatility or speed**, not direction: do touches of strong levels resolve faster or with a bigger move than random?
- **Regime:** high vs low volatility, and around macro events (Phase 6).

## R2 (pre-registered 2026-12-12, before any event data was fetched): CPI & payrolls event study
**Releases:** US CPI (FRED release 10, BLS) and Employment Situation (FRED release 50), all at 08:30 New York time. Sample: releases from 2016-01 onward that have 1-minute bars; the expectation model needs 36 prior releases, which come from vintages back to 2013.

**Headline figures (first release, from ALFRED vintages on the release date):**
- CPI: m/m % change of CPIAUCSL (SA)
- Payrolls: monthly change in PAYEMS (thousands)

**Expectation (no free historical consensus):** AR(1) on past first-release values, fitted by OLS on the trailing 36 releases using only data available before the release. Surprise `S = (actual − expected) / σ_resid`. This measures news *relative to a simple model*, not relative to market consensus, so effects are expected to be attenuated.

**Prices:** Alpaca SIP 1-minute bars (extended hours) for SPY, QQQ, IWM, TLT. Reference price P0 = close of the 08:29 ET bar (the last bar fully before the release).
- Windows: pre-drift T−30m→T−1m; reaction T→T+1m, T+5m, T+30m; T→16:00 close; T→next-day close.
- Control: the same clock windows on the 10 nearest prior weekdays with no CPI, payrolls or FOMC decision.

**Hypotheses:**
- H1 (direction): a positive CPI surprise → negative SPY/QQQ/IWM returns and negative TLT returns (yields rise); a positive payrolls surprise → negative TLT. The SPY sign for payrolls is regime-dependent, so it is two-sided.
  - Test: OLS slope of r(T→T+5m) on S, with Spearman ρ as a robustness check.
- H2 (volatility): realized vol over T→T+30m exceeds the control days' same-window RV. Test: the ratio of means, with a paired t-test on log ratios.
- H3 (decay): the 5-minute RV ratio vs control falls below 1.5× within 60 minutes for SPY. Reported descriptively.

**Robustness:** excluding Mar 2020 to Dec 2020 (COVID payroll outliers); winsorizing S at ±4.

**Variants planned:** this single specification. Anything added later gets logged as a new variant.

## R3 (pre-registered 2026-12-12, after R2's SPY/QQQ trial and before any predictive model was fitted): walk-forward event prediction
**Context:** the user asked for ≥ 90% accuracy. Searching specifications until a backtest shows 90% would be overfitting, so R3 fixes its targets, features and models in advance, runs once, and reports every cell. Any later change is a new variant.

**Protocol:**
- Separate cells for each (release ∈ {CPI, NFP}) × (ETF ∈ {SPY, QQQ, IWM, TLT}).
- Expanding window: the model for event *i* is fitted only on events < i, with the first 36 events as warm-up and no refitting on the test event.
- Accuracy reported with a Wilson 95% CI, against the **majority-class baseline** computed from the training window only.
- Also reported: Brier score and a one-sided binomial test that accuracy beats the baseline rate.

**Targets and models** (logistic regression, IRLS with ridge λ = 1e−3):
| id | target (y = 1 when) | features | known at |
|---|---|---|---|
| V1 | RV(T→T+30m) > RV of the same window on control days | intercept only (base rate) | before T |
| V2 | RV(T→T+30m) > 2 × control | log(pre-RV ratio): RV(T−30m→T) ÷ control pre-window RV | before T |
| D1 | r(T→T+5m) > 0 | S (winsorized ±4) | T (needs the number within seconds) |
| D2 | r(T+1m→T+5m) > 0 | S (winsorized ±4) | T+1m (a tradable delay) |
| D3 | as D1, but only events with \|S\| ≥ 1 | S | T |

**Success criteria (set now):** a target "works" if out-of-sample accuracy beats its training-window baseline with p < 0.05 after a Bonferroni correction over the 40 cells (5 targets × 8 cells), i.e. p < 0.00125. Accuracy ≥ 90% is reported where reached, but a high-base-rate target (V1) reaching 90% is mostly the base rate, not skill, and will be described that way.

## R4 (pre-registered 2026-12-12, after the R3 trial on SPY/QQQ, before running any R4 model): the market-implied surprise
**Motivation:** R3 shows that the AR(1) surprise has no out-of-sample directional power (attenuation). The first-minute return r(T→T+1m) is the market's *own* reading of the surprise, and it can be traded at T+1m. Does it continue, or reverse?
| id | target | feature | known at |
|---|---|---|---|
| M1 | sign r(T+1m→T+30m) | r(T→T+1m), the same ETF | T+1m |
| M2 | sign r(T+1m→16:00) | r(T→T+1m), the same ETF | T+1m |

Same walk-forward protocol and logistic model as R3. The Bonferroni family grows to 56 cells (7 targets × 8), so α = 0.05/56 ≈ 0.00089 for *all* R3+R4 cells.

### R2 results (run 2026-12-12, all four ETFs, 130 CPI + 130 NFP releases, 2016-02 → 2026-12)
Full tables: `data/reports/eventstudy.md` (regenerate with `pnpm releases && pnpm eventstudy`).
- **H2 (volatility): confirmed everywhere.** RV(T→T+30m) is 2.35–3.35× control for CPI and 2.63–2.93× for NFP; every cell has p < 0.001.
- **H3 (decay):** the 5-min RV ratio falls below 1.5× after 25–45 min for CPI and 40–60 min for NFP. SPY after CPI: 5.4× in the first 5 minutes, then 2.1, 1.9, 1.6, 1.5…
- **H1 (direction), CPI: confirmed for all four ETFs at T+5m.** SPY −10.8 bp per 1σ (p = 0.014), QQQ −14.4 (0.012), IWM −16.6 (0.010), TLT −7.7 (0.045). It survives ex-COVID and winsorized variants.
  - **The effect fades by the close.** SPY β is −10.9 at T+1m and −9.7 at T+30m, then +3.3 (p = 0.69) at the close: the intraday reaction does not persist.
- **H1, NFP:** no equity effect. **TLT ex-COVID β = −19.6 bp per 1σ (p < 0.001), Spearman ρ = −0.41 (p < 0.001)**: stronger payrolls → higher yields → lower bond prices. The full-sample OLS is swamped by the 2020 outliers, as the pre-registered robustness check anticipated.
- **Known limitation:** the NFP surprise σ uses windows containing COVID prints, so S is badly scaled for 2020–2023 (mean |S| 3.52 vs 0.86 for CPI). A robust-σ (MAD) surprise is a candidate variant, *not yet run*.

### R3 + R4 results (run 2026-12-12, once, as pre-registered; 56 cells, Bonferroni α = 0.00089)
Full table: `data/reports/predict.md` (`pnpm predict`).
- **No cell beats its baseline after correction.**
- **V1 (vol above a normal day): 88–99% accuracy, identical to the base rate.** Release days are almost always more volatile, and the intercept-only model just learns that. This is *the only target above 90%*, and it is not skill.
- **D1–D3 (direction from the AR(1) surprise):** 35–62% for equities, at or below baseline. The significant in-sample CPI β does **not** translate into out-of-sample directional accuracy.
- **Closest miss: D1 NFP → TLT, 77.0% (95% CI 67.1–84.6%) vs a 60.9% baseline, p = 0.001,** with Brier 0.204 vs 0.240. It is consistent with the R2 TLT/NFP finding but does not clear α = 0.00089. Classed as *suggestive*, to be confirmed on forward data only.
- **M1/M2 (first-minute momentum):** 46.7–60.4%, nothing significant.

**Variants tried to date:** R1 (1), R2 (1 spec + 2 robustness checks), R3 (5 targets), R4 (2 targets).
**Conclusion for the paper:** CPI/NFP releases reliably move volatility. The direction of the move is predictable from surprise *in sample* (CPI → all four ETFs; NFP → TLT), but an AR(1) surprise is too noisy a proxy to turn that into out-of-sample accuracy. The natural next step is a true consensus surprise: the forward FairEconomy archive, or a purchased consensus history.

**Decision (2026-12-12):** no paid consensus history. The consensus-surprise study waits on the forward FairEconomy archive (started 2026-12-11). With ~12 CPI and ~12 NFP releases a year, a minimal out-of-sample test (≥ 24 of each) is about two years away. The R3/R4 protocol will be re-used unchanged and pre-registered again before that run.
