# MERIDIAN

**M**acro **E**vent **R**esponse, **I**nflection **D**etection & **I**ntermarket **AN**alysis.

MERIDIAN is a learning-first quant system on Cloudflare. It streams US index ETF data, detects support and resistance (S/R), archives the economic calendar and consensus forecasts, and measures how prices react to releases. Every claim is tested against a null hypothesis.

- Architecture & roadmap: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Learning track: [docs/learn/](docs/learn/README.md)
- Progress: [tasks/todo.md](tasks/todo.md)

## Layout
| Path | What |
|---|---|
| `packages/quant` | Pure TypeScript math: returns, stats & tests, OLS, indicators, volatility, S/R levels, walk-forward evaluation |
| `packages/data` | Provider clients: Alpaca, FRED/ALFRED, Treasury CSV, FairEconomy calendar |
| `packages/lake` | DuckDB (Node) over Parquet, with the same layout locally (`data/lake`) and on R2 |
| `apps/backtest` | CLIs: `backfill`, `levels`, `backtest` |
| `apps/worker` | Cloudflare Worker: archiver crons, D1 schema; later the ingestor DO, Queues and Workflows |

## Quick start
```bash
pnpm install
pnpm test                          # 36 unit tests, incl. textbook values and the random-walk canary
pnpm backtest --synthetic          # S/R on random walks: edge must be ~0
pnpm backfill --rates              # Treasury curve -> Parquet (no key); FRED too if FRED_API_KEY is set
cp .env.example .env               # add ALPACA_KEY_ID / ALPACA_SECRET_KEY, then:
pnpm backfill --bars && pnpm backtest --symbol SPY && pnpm levels --symbol SPY
```

Worker (local): `cd apps/worker && cp .dev.vars.example .dev.vars && pnpm db:migrate:local && pnpm dev`, then `curl "localhost:8787/__scheduled?cron=15+*/6+*+*+*"`.
