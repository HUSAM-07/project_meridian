# Module 4: Event studies, surprises and volatility decay

**Code:** `packages/quant/src/eventstudy.ts`, `apps/backtest/src/releases.ts`, `apps/backtest/src/eventStudy.ts`
**Result:** R2 in `docs/paper/results-log.md`

## 1. The question
Markets price *expectations*. When CPI comes out at 0.3% and everyone expected 0.3%, nothing new was learned and price should barely move. When it comes out at 0.5%, that is **news**. An event study measures how prices respond to the news component of an announcement, in a window narrow enough that little else happened.

The classic recipe (MacKinlay, 1997) has four steps:
1. **Define the event and its time T.** For US CPI and payrolls this is 08:30 New York time, before the cash open. The futures market and pre-market ETF trading are already live, so the reaction is visible minute by minute.
2. **Define "normal".** What would the return or volatility have been with no event? In daily studies this is a market model (r = α + β·r_market). At minute scale over a few minutes, expected returns are essentially 0. "Normal" volatility is measured from **control days**: the same clock window on nearby days with no release.
3. **Measure the abnormal part** in windows around T.
4. **Test** whether it is distinguishable from noise across many events.

## 2. Timing discipline (where most event studies go wrong)
- A 1-minute bar stamped 08:30 contains trades from 08:30:00 to 08:30:59, so **it is already part of the reaction**. The pre-event price is the close of the **08:29** bar (`priceAt(T)` in the code).
- New York time shifts against UTC with daylight saving: 08:30 ET is 13:30 UTC in winter but 12:30 UTC in summer. Hard-coding 13:30 UTC would put every summer event an hour late. See `nyToUtc`, which has tests on both sides of the March switch.
- Minutes with no trades have no bar. Pre-market liquidity is thin, so `priceAt` carries the last price forward, with a staleness cap.

## 3. Surprises without consensus data
The textbook surprise is `actual − consensus forecast`. Free historical consensus does not exist (see the cost notes in the architecture doc), so R2 uses a **model expectation**:

    x_t = a + b·x_{t−1} + e_t        (AR(1), fitted by OLS on the trailing 36 releases)
    E[x_t] = a + b·x_{t−1}
    S_t = (x_t − E[x_t]) / σ_e       (standardized surprise, in "sigmas")

Three things matter here:
- **Point-in-time data.** CPI and payrolls are revised. Payrolls in particular are revised substantially over the next two months. The study uses the value **as first published**, read from ALFRED's vintage on the release date. With revised data, the regression would include information the market did not have on the day (look-ahead bias).
- **Real-time estimation.** The AR(1) for release *t* uses only releases before *t*. A unit test checks that changing the release value does not change its own expectation.
- **Attenuation.** The market's consensus is a much better forecaster than an AR(1). Part of what the model calls "surprise" was already expected, which adds noise to S. Noise in a regressor biases the slope toward zero (**errors-in-variables**). So the β estimated here is a *lower bound* on the true sensitivity to news. This argument goes in the paper, together with the forward archive of real consensus (FairEconomy snapshots).

## 4. What is measured
| Quantity | Definition | Why |
|---|---|---|
| Pre-drift | log return T−30m → T | Leakage or positioning before the number |
| Reaction | log return T → T+1m, +5m, +30m | How fast the price absorbs the news |
| Day and next day | T → 16:00 ET, T → next close | Does the move persist, or reverse? |
| RV30 | √Σ r² of 1-min returns over T → T+30m | How violent the repricing is, regardless of direction |
| Decay curve | RV per 5-min bucket ÷ control RV | How long the "event regime" lasts |

Returns are reported in **basis points** (1 bp = 0.01%).

## 5. Tests
- **H1, direction:** OLS `r(T→T+5m) = α + β·S + ε`. β is "bp of move per 1σ of surprise". Spearman ρ (rank correlation) checks that a few extreme events are not driving it.
- **H2, volatility:** for each event, `log(RV_event / RV_control)`, then a t-test that the mean is 0. Logs make the ratio symmetric (2× and 0.5× are equal distances from 1) and tame its right skew.
- **H3, decay:** the bucket at which the ratio first drops below 1.5×.
- **Robustness:** excluding 2020 (COVID payroll prints were ±20σ and would dominate any OLS); winsorizing S at ±4.

## 6. Reading the results
- A **significant H2 with an insignificant H1** is common and meaningful. It says the release reliably causes repricing, but a crude surprise measure cannot predict the direction. That is a case for better consensus data, not a failure.
- Expected sign patterns: hotter CPI → higher yields → **TLT down** (bond prices fall as yields rise) and usually equities down. Stronger payrolls → TLT down, with equities ambiguous ("good news is bad news" when it implies tighter policy).
- Compare β across horizons. If β at T+5m is significant but shrinks by the close, the initial move partly reverses (overreaction). If it grows, information keeps being absorbed (underreaction or drift).

## 7. What MERIDIAN found (R2–R4, 2016–2026)
- Volatility: 30-minute RV after the release is **~3× a normal day's** for every ETF, decaying below 1.5× within 25–60 minutes.
- Direction: a 1σ CPI surprise moves SPY **−11 bp** in the first five minutes (QQQ −14, IWM −17, TLT −8), and the move has faded by the close. Payrolls matter for bonds (TLT −20 bp per 1σ ex-COVID), not equities.
- Prediction: when tested walk-forward, none of these turned into a direction forecast that beats a naive baseline. The best case, payrolls → TLT at 77% vs a 61% baseline, misses the corrected significance bar.

**The lesson:** "statistically significant in sample" and "predictable out of sample" are different claims. A slope can be real and still too weak relative to noise to call individual events. Accuracy near 90% appears only where the base rate is already 90% (release days are volatile), and a model that only learns the base rate has no skill. Always report the baseline next to the accuracy.

## Exercises
1. Why would using *revised* payrolls overstate how predictable markets are? Give the direction of the bias.
2. RV over 30 one-minute returns vs over 6 five-minute returns: which is noisier, and which is more affected by bid-ask bounce?
3. Suppose the AR(1) surprise has correlation 0.5 with the true (consensus) surprise. Roughly how much does that shrink β? (Hint: attenuation factor = var(true) / var(measured).)
4. V1 scores 96.7% accuracy on NFP/SPY. Why is that number not evidence of a useful model? What single comparison exposes it?
