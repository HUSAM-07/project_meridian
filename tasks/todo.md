# MERIDIAN — Todo

Plan: [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md) (v2, reconciled with meridian-brief.pdf)

## Phase 0 — Setup & start the clocks
- [x] Monorepo (pnpm, TS, vitest), .env.example, .gitignore
- [x] D1 schema: events, event_windows, levels, runs, ai_calls, archive_log
- [x] wrangler config: D1, R2, crons
- [x] Archiver crons: FairEconomy JSON every 6h → R2; FRED (incl. ICE BofA spreads) → R2; Treasury CSV → R2
- [x] Learn module 0: market structure, IEX vs SIP, UTC discipline
- [x] Create D1 + R2, apply migrations, deploy worker, set ADMIN_TOKEN (2026-12-12)
- [x] Calendar ingest endpoint + `pnpm push:calendar` (feed 429s Cloudflare egress)
- [ ] Schedule `push:calendar` off-Cloudflare (every 6h)
- [x] FRED key set (worker secret + .env); live archivers stored 10 series / 71,785 obs to R2; local lake backfilled 2016→
- [ ] Phase 6: ALFRED first-release for revisable macro series must chunk real-time windows (FRED caps 2,000 vintages/request)
- [x] Alpaca keys; backfilled SPY/QQQ/IWM/TLT daily 2016→ (2,751 bars each, in-progress bar excluded)
- [x] R1: real-data S/R vs null, no edge (pooled −0.5 pts, p = 0.63); see docs/paper/results-log.md
- [ ] Pre-register R2 hypotheses (intraday, conditioning, speed/vol outcome) before running
- [ ] **User:** create AI Gateway (Phase 7)

## Phase 1 — Quant core
- [x] returns, stats (moments, t/binomial/normal CDFs), bootstrap (seeded RNG), OLS
- [x] indicators: SMA, EMA, ATR (Wilder), RSI (Wilder), Bollinger, VWAP
- [x] volatility: realized, annualized, EWMA, Parkinson
- [x] Learn module 1: returns & volatility

## Phase 2 — Support/resistance engine
- [x] swing pivots by prominence with confirmation lag
- [x] ATR-scaled clustering, volume-weighted KDE, volume profile / POC
- [x] level scoring (touches, density, volume, age)
- [x] Learn module 2: S/R as a statistical object

## Phase 3 — Backtester
- [x] walk-forward touch→bounce/break evaluation
- [x] random-level null baseline, two-proportion z-test, block bootstrap CI
- [x] synthetic GBM sanity check (edge ≈ 0)
- [x] backfill CLI (Alpaca daily bars) → local Parquet lake via DuckDB
- [x] Learn module 5: backtesting biases

## Phase 4+ — see ARCHITECTURE.md

## Review
### Phases 0–3 (2026-12-12)
- 36 tests pass (`pnpm test`); `tsc -b` clean across 5 packages.
- Synthetic canary: mean S/R edge −0.11 pts over 6 GBM paths, no p < 0.05, so no look-ahead.
- Worker verified locally (wrangler dev + local D1/R2): calendar cron stored 29 USD events with 16 forecasts; a re-run added 0 duplicate snapshots; Treasury archived 3,304 points; FRED fails cleanly without a key.
- Treasury curve backfilled to Parquet; DuckDB query gives 2s10s = 15 bp on 2026-12-10.
- **Not yet run:** real SPY backtest (needs Alpaca keys), FRED backfill (needs key), remote deploy (needs D1/R2 created + approval).
