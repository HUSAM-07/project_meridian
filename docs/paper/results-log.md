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
