# MERIDIAN (v2, reconciled with the user's brief `meridian-brief.pdf`)
Macro Event Response, Inflection Detection & Intermarket ANalysis

## Decisions
| Area | Choice |
|---|---|
| Markets | SPY, QQQ, IWM, TLT. Coinbase BTC-USD is a 24/7 *plumbing test* stream only, never used in the macro studies |
| Granularity | Daily bars for levels and correlations; 1-minute bars around releases |
| Language | TypeScript everywhere. Research runs on **DuckDB via its Node bindings** (`@duckdb/node-api`) over Parquet |
| Storage (adopted from brief) | R2 Parquet/Iceberg via Basin Pipelines for `bars_1m`, `bars_1d`, `ticks`, `macro_series` (vintage-aware) and `yield_curve`. D1 holds only hot, relational data: `events`, `event_windows`, `levels`, `runs`, `ai_calls` |
| AI | Claude API key, called through AI Gateway. Inputs are structured state only. Every call logs the model and prompt version |
| Cloudflare | Workers Paid (already on). No other plan needed |

## Changes adopted from the brief
1. **Start the clocks first.** Some data is forward-only or disappearing, so its archivers ship in Phase 0:
   - FairEconomy JSON polled weekly, raw JSON plus snapshot time stored in R2
   - ICE BofA spreads (BAMLH0A0HYM2, BAMLC0A0CM): FRED now keeps only 3 years
   - Treasury par-curve CSV
2. **Workflow snapshot grid:** T-30m, T-5m, T+1m, T+5m, T+30m, T+24h.
3. **Three-tier ablation** is the paper's central table:
   - math/technical analysis only
   - plus macro and surprises
   - plus AI regime labels
   - All three run on identical walk-forward splits, costs and metrics.
4. **LLM leakage guard:** the AI tier is evaluated only on data after the model's training cutoff, or on forward paper trading.
5. **Ingestor:** Alpaca IEX for ETFs, Coinbase for the plumbing test, Kraken as fallback. Binance is avoided because of the geoblock risk.
6. Schemas follow the brief's section 3. All timestamps are UTC. FairEconomy times arrive with a New York offset and are converted to UTC on ingest.

## Corrections to the brief
- **The $17.50 tier is avoidable.**
  - Duration is billed per *object*, and Cloudflare rounds billable overage up to whole 1M GB-s blocks (confirmed in the Cloudflare docs).
  - So use **one ingestor DO that holds all outbound sockets**: 331,776 GB-s a month if always on, which is under the 400k included.
  - The Alpaca socket closes outside market hours (about 27% of the week), and Coinbase runs only during plumbing tests.
  - Result: the bill stays at $5.
- **Parkinson formula:** it is σ² = (1/(4 ln 2))·(**ln**(H/L))². The brief dropped the ln.
- **Data sources:** use Alpaca bars for daily *and* intraday history (since 2016). Tiingo is dropped, which leaves the minimum keys at Alpaca + FRED (+ BLS + Anthropic later).

## Paid-plan guidance
- **Cloudflare:** Workers Paid is sufficient. R2 and Basin need a card on file but stay within the free tier at this volume.
- **Anthropic:** pay-as-you-go. Set a spend limit.
- **Consensus history (decide at the event-study phase, not now):**
  - $0 forward archive vs a one-off EODHD month at $59.99 (2019 onward, check its storage terms), or FMP Starter at $29 for one year.
  - The free fallback is an AR-model expectation, which is also a paper baseline.

## Repo layout
```
packages/quant/   pure TS math: returns stats regression indicators volatility levels eventstudy metrics rng
packages/data/    provider clients: alpaca fred treasury faireconomy coinbase bls; zod schemas; UTC time utils
packages/lake/    DuckDB (Node) Parquet read/write; the same layout locally (data/lake) and on R2
apps/backtest/    CLIs: backfill, levels, backtest (walk-forward + null baseline), synthetic sanity check
apps/worker/      Cloudflare: archiver crons, ingestor DO, queue consumer, Workflows, API, D1 migrations
docs/learn/       curriculum modules (each linked to its code); docs/paper/ methodology log
```

## Phases
- **Phase 0: Setup and start the clocks.**
  - Monorepo, D1 schema, wrangler config.
  - Archiver crons for FairEconomy, ICE spreads, Treasury CSV and the FRED vintage snapshot (to R2/D1).
  - Learn module 0: market structure, IEX vs SIP, UTC discipline.
- **Phase 1: Quant core.**
  - returns, volatility (incl. Parkinson), statistics, t and binomial tests, bootstrap, OLS, indicators.
  - Learn module 1: returns and volatility.
- **Phase 2: S/R engine.**
  - swing pivots by prominence (confirmation lag, so no look-ahead), then ATR-scaled clustering, plus a volume-weighted KDE and a VWAP/volume profile.
  - Learn module 2.
- **Phase 3: Backtester.**
  - Walk-forward level test (touch within k·ATR, then bounce m·ATR before break) compared against a random-level null.
  - **Sanity check: on a synthetic random walk the edge must be about 0.**
  - Learn module 5 (backtesting biases).
- **Phase 4: Streaming.** Single multiplexed ingestor DO, then Queue, then Basin/R2 and D1; keepalive cron; reconnect test.
- **Phase 5: Rates and intermarket.** Correlation of changes, ADF test, Engle-Granger cointegration, Granger causality. Learn module 3.
- **Phase 6: Event Workflows.** Surprise scores, MacKinlay abnormal return and CAR, volatility decay. Learn module 4. Consensus purchase decided here.
- **Phase 7: AI layer, three-tier ablation, paper.**

## Verification
- `pnpm test`: textbook-value unit tests (e.g. Wilder's RSI example, closed-form OLS).
- `pnpm backtest --synthetic`: shows no significant edge on GBM. This is the look-ahead canary.
- `pnpm backtest --symbol SPY`: report with p-values vs the null.
- `wrangler dev` for the crons and Workflows; vitest-pool-workers tests.

## Deployment notes (2026-12-12)
- Live: `https://meridian.shipwith.si` (Cloudflare Custom Domain; workers.dev disabled; D1 `meridian`, R2 `meridian-lake`, crons `15 */6 * * *` and `30 22 * * 1-5`).
- Dashboard: `apps/web` (Vite + TypeScript, no framework) built to static assets the Worker serves; the Worker runs only for `/api/*`, `/admin/*`, `/health`, `/events`. Style from `taste/mono-glow-dashboard`. Deploy both with `pnpm run deploy` (not `pnpm deploy`, which is a pnpm built-in).
- API (read-only, edge-cached): `/api/status` (archive health), `/api/market?symbol=` (Alpaca daily bars + S/R levels, 15 min), `/api/rates` (Treasury curve + FRED spreads from R2, 30 min), `/api/next` (next CPI/NFP/FOMC: FRED release dates, else the BLS/Fed schedules in `packages/data`, 30 min), `/api/live` (event Workflow results, 1 min).
- Event Workflow `meridian-event` (`apps/worker/src/events.ts`): the calendar cron creates one instance per release ≤ 7 days ahead (id `NFP-2027-01-08`). Freezes the consensus at T−30m, measures 10 quiet control days, then reads SIP 1-min bars at T+21m (SIP lags 15 min on Alpaca Basic), T+2h20, close+20m and next close+20m, and fetches the actual from FRED's first-release vintage (retried every 15 min). Results in D1 `event_results` / `event_reactions`. The reaction maths (`packages/quant/src/reaction.ts`) and headline definitions (`packages/data/src/headline.ts`) are shared with the historical study, so live rows pool with it. Backfill/dry run: `POST /admin/event {"release","date"}` (≥ 2 days old, no consensus).
- Research panel data: `apps/web/public/research.json`, regenerated with `pnpm export:research` after `pnpm eventstudy`.
- **The FairEconomy feed returns HTTP 429 to Workers.** It sits behind Cloudflare and rate-limits Cloudflare's shared egress, while the same request from a normal IP succeeds. It also allows only a few requests per IP every few minutes. Approach:
  - The worker cron still tries every 6h (free, harmless).
  - The reliable path is an off-Cloudflare fetcher: `pnpm push:calendar` fetches once, with no retries, and POSTs the raw JSON to `/admin/ingest/calendar` (bearer `ADMIN_TOKEN`). The worker validates the payload with the same parser before writing.
  - We do not spoof headers or rotate IPs to get around the limit.
