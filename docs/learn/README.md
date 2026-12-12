# MERIDIAN learning track

Each module is learned right before its code is built, links to that code, and becomes a section of the paper.

| # | Module | Code | Status |
|---|---|---|---|
| 0 | [Market structure & data hygiene](00-market-structure.md) | `packages/data` | ready |
| 1 | [Returns & volatility](01-returns-and-volatility.md) | `packages/quant/src/{returns,stats,volatility}.ts` | ready |
| 2 | [Indicators & support/resistance](02-support-resistance.md) | `packages/quant/src/{indicators,levels}.ts` | ready |
| 3 | Yield curve, correlation, cointegration | Phase 5 | planned |
| 4 | [Event studies, surprises & volatility decay](04-event-studies.md) | `packages/quant/src/{eventstudy,classify}.ts`, `apps/backtest/src/{releases,eventStudy,predict}.ts` | ready |
| 5 | [Backtesting & statistical evidence](05-backtesting.md) | `packages/quant/src/{levelEval,metrics}.ts`, `apps/backtest` | ready |

How to use a module: read the "idea" section, work the exercise by hand, then read the code and run its test (`pnpm test`).
