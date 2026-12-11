# Lessons

- **Read user-supplied architecture docs before scaffolding.** The user had a researched brief (meridian-brief.pdf) that changed storage (R2 Parquet via Basin), phase order ("start the clocks" archivers first) and paper design (3-tier ablation). Ask early whether a spec/brief already exists for greenfield projects.
- **Don't hammer fragile free feeds while testing.** Retrying a 429 (plus manual curls) exhausted FairEconomy's per-IP allowance. Fetch once, cache the payload, test parsers on the cached copy; set retries=0 for feeds with tight per-IP limits.
- **Free feeds behind Cloudflare may block Workers' shared egress.** Test each external source *from a deployed Worker* before designing around it; keep an off-Cloudflare push path (authenticated ingest endpoint) as the fallback.
