# CONTEXT

Short working state for the next session (person or AI). Read this first, then `README.md`.
Keep it under ~40 lines. Update it at the end of every working session. This repo is public: keep this file technical — no credentials, business plans or private notes.

## Current focus
- Tesla Supercharger pricing tracker, US first, while the scraper is hardened. Live on GitHub Pages.

## Decisions locked
- Working notes live in `AGENTS.md` (commands, gotchas, scrape scope).
- Scrape transport: Scrapling HTTP by default; CloakBrowser is opt-in via `SCRAPE_TRANSPORT` (`docs/scrape-proxy.md`).
- Department of Energy (AFDC) prices are “listed, not live”: never mixed into observations, estimates or predictions.
- Data refresh, self-heal and social posts run on scheduled workflows.

## Verify (run before calling anything done)
```bash
npm ci
npm test            # core, station search, scrape policy/transport/health/parser, scrapling
npm run build
npm run test:e2e    # Playwright; needs browsers installed
```
Expected: every test script exits 0 and the build succeeds; same steps as `ci.yml`. Scrape and data-refresh scripts hit live sites — don't run them as a routine check.

## Open questions / deferred
- ~240 AFDC sites with a listed price (all opened in 2026) are missing from `stations.json`; the importer does not add stations.
- CloakBrowser is untested against Tesla: needs `CLOAKBROWSER_LICENSE_KEY` and probably a residential `SCRAPE_PROXY`.
- Price refresh, data update, self-heal and Pages workflows are manually disabled (last refresh failed 2026-11-11).
- Issues #12 (drift detector), #13 (weekly backlog), #14 and #60 (self-heal needs attention).
- Dependency PRs #77–#82 and #98 are merged.
- Dark-only by design: `src/tesla-app.css` locks the canvas dark regardless of OS appearance. A light theme is an open product decision, not a bug.

## Pick up here
Run Proxy Doctor with transport `cloakbrowser`, then look at self-heal issues #60 and #14.

_Last updated: 2026-12-24_
