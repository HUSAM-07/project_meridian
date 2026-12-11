# Module 0 — Market structure & data hygiene

## What you are actually looking at
- **Trade (tick):** one execution, with price, size and time. **Quote:** the best **bid** (highest price someone will buy at) and **ask** (lowest price someone will sell at). Their difference is the **spread**, the cost of trading immediately.
- **Bar (candle):** ticks summarized over an interval: Open, High, Low, Close, Volume (OHLCV). MERIDIAN uses daily bars for levels and 1-minute bars around economic releases.
- **ETF:** a fund that trades like a stock. SPY ≈ S&P 500, QQQ ≈ Nasdaq-100, IWM ≈ Russell 2000 (small caps, the most rate-sensitive), TLT ≈ 20+ year Treasuries (a tradable proxy for long yields: **when yields rise, TLT falls**).

## IEX vs SIP: why the free stream is "partial"
US stocks trade on 16 exchanges plus off-exchange venues. The **SIP** (Securities Information Processor) consolidates all of them into the official tape. Alpaca's free real-time feed is **IEX only**, one exchange with a single-digit share of volume. Consequences:
- Prices are right (arbitrage keeps venues aligned), but **volume is a small slice**, so volume-weighted features computed live will differ from history.
- MERIDIAN therefore builds historical bars from **SIP** (free on Alpaca except the last 15 minutes) and treats live IEX volume as *relative* only.

## Adjusted prices
On an ex-dividend day the price drops by about the dividend, which is not a loss. Splits change the price scale. **Adjusted** history back-propagates both, so returns are economically correct. The backfill requests `adjustment=all`. Pitfall: adjusted *levels* (support at 412.37) differ from what was on screen back then. That is fine for statistics but matters when you compare against a chart.

## Time discipline (the most common silent bug)
- Store **UTC epoch milliseconds** everywhere. Convert only for display.
- US releases are usually at **08:30 New York time**, which is 13:30 UTC in winter and 12:30 UTC in summer (DST). The calendar feed carries `-05:00`/`-04:00` offsets; `parseFairEconomy` converts them. Test: `packages/data/test/parsers.test.ts`.
- Keep **provider time** and **receive time** separately (the brief's schema). Their gap is your latency, and in backtests it tells you what you could *not* have known yet.

## Look-ahead bias, first encounter
Economic data gets **revised**. CPI printed at 0.3% may later read 0.4%. A backtest that uses today's FRED value for a 2019 decision cheats. FRED/ALFRED's `realtime_start/realtime_end` (and `output_type=4`, first release) give the value as published. MERIDIAN also archives forecasts and FRED views daily, building its own point-in-time history.

## Exercise
1. Today's 2s10s from the lake was 4.93 − 4.78 = **0.15 pp = 15 bp** (Treasury, 2026-12-10). What does a negative value mean, and why do people call it a recession signal? (Answer in Module 3.)
2. A CPI release is scheduled for `2026-07-15T08:30:00-04:00`. What UTC millisecond timestamp should be stored?

**Terms:** bid, ask, spread, tick, bar/OHLCV, SIP, IEX, adjusted price, basis point (bp = 0.01%), revision, vintage, look-ahead bias.
