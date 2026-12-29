# CONTEXT

Short working state for the next session (person or AI). Read this first, then `README.md`.
Keep it under ~40 lines. Update it at the end of every working session. This repo is public: keep this file technical — no credentials, business plans or private notes.

## Current focus
- Tesla Supercharger pricing tracker, US first, while the scraper is hardened. Live on GitHub Pages.

## Decisions locked
- Working notes live in `AGENTS.md` (commands, gotchas, scrape scope).
- Scrape transport: Scrapling HTTP by default; CloakBrowser is opt-in via `SCRAPE_TRANSPORT` (`docs/scrape-proxy.md`).
- Department of Energy (AFDC) prices are “listed, not live”: never mixed into observations, estimates or predictions.
- OCPI 2.3.0 authorized provider sync discovers sender endpoints, authenticates, and imports paginated Locations/Tariffs; no provider is configured by default and no OCPI rate is a Tesla observation. See `docs/ocpi-integration.md`.
- Data refresh, self-heal and social posts run on scheduled workflows.
- GitHub delays this repo's timers heavily (median gap ~5 h for the 20- and 30-minute jobs, Oct–Nov 2026), so jobs that must publish start `pages.yml` themselves.
- Community price reports: `ingest-price-report.yml` reads every open report issue (hourly and on each new report), recognised by the form's headings, not a label. `priceReview.mjs` holds doubtful prices (Google Form ones become issues) until the owner comments `/approve`. Issue text must never go in a `run:` line.

## Verify (run before calling anything done)
```bash
npm ci
npm test            # core, station search, scrape policy/transport/health/parser, scrapling
npm run build
npm run test:e2e    # Playwright; needs browsers installed
```
Expected: every test script exits 0 and the build succeeds; same steps as `ci.yml`. Scrape and data-refresh scripts hit live sites — don't run them as a routine check.

## Open questions / deferred
- `npm run discover:new` appends newly opened stations and corrects outdated Tesla links; the weekly Listed Prices workflow runs it.
- CloakBrowser tested 2026-12-24: all 4 reachable configured proxies were blocked by Tesla; 4 others did not connect. Direct from GitHub Actions it gets Akamai's challenge page, which counts as blocked.
- Price refresh, data update and self-heal workflows are manually disabled (last refresh failed 2026-11-11).
- Issues #12 (drift detector), #13 (weekly backlog), #14 and #60 (self-heal needs attention).
- Dependency PRs #77–#82 and #98 are merged.
- Dark-only by design: `src/tesla-app.css` locks the canvas dark regardless of OS appearance. A light theme is an open product decision, not a bug.

## Pick up here
Get a working residential `SCRAPE_PROXY` and re-run Proxy Doctor, then look at self-heal issues #60 and #14.

_Last updated: 2026-12-24_
