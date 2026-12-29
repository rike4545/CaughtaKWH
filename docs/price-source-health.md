# Price source health and evidence policy

The scraper writes `data/scrape-health.json`; the refresh workflow then builds
`data/source-health.json` and publishes it with the other public data files.
The source-health document is deliberately separate from price observations.

## Source classes

- **Tesla public station pages**: automated observations. A scrape attempt is
  not a successful price capture; only captured headline rates count as live
  Tesla price observations.
- **Community reports**: human-submitted evidence. Reports pass validation and
  any required owner approval before they can enter accepted observations.
- **AFDC / DOE directory prices**: listed reference values only. They are never
  converted into Tesla live observations, predictions, member rates, or
  non-member rates.
- **Tesla Fleet API**: account-specific charging-session history. Tesla's
  documented charging-sessions endpoint is restricted to business accounts
  that own a vehicle fleet; it is not a network-wide live Supercharger tariff
  source. Do not configure this as a replacement for station-page pricing.

## Failure behavior

When Tesla blocks requests or returns no usable pricing, keep existing history,
mark the source unavailable/blocked, and expose its last check time. Never
replace missing live rates with AFDC listed prices, predictions, or stale
observations without labeling their provenance and age.
