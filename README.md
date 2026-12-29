# CaughtaKWH

Track Tesla Supercharger pricing trends, spot cheaper charging windows, and find nearby stations faster. CaughtaKWH is focused on United States Superchargers first while the scraper is hardened, with Canada and Mexico planned after the data pipeline is steadier.

## Live Site

https://rike4545.github.io/CaughtaKWH/

## Support Development

If CaughtaKWH is useful to you, support continued development here:

https://linktr.ee/teslafi

---

## What is CaughtaKWH?

CaughtaKWH is a public Tesla Supercharger analytics project for United States Superchargers that:

- Tracks publicly observable Supercharger pricing data
- Builds pricing history over time
- Estimates lower-cost charging windows
- Helps drivers compare nearby charging options
- Shows pricing freshness and confidence levels
- Works entirely as a static GitHub Pages deployment

The project focuses on transparency:

- Tesla remains the source of truth
- Public pricing visibility varies by station
- Some stations expose pricing publicly, others do not
- Confidence and freshness indicators are shown clearly
- Prices older than 2 hours are treated as historical, not current

---

# Features

## Find Nearby Superchargers

Search by:

- ZIP code (recommended)
- Current location
- City or station name
- State filtering

Nearby mode automatically ranks the closest stations.

---

## Track Pricing Trends

CaughtaKWH stores historical pricing observations and displays:

- Tesla/member pricing
- Non-Tesla pricing (when available)
- Lowest observed pricing
- Price volatility
- Historical pricing charts
- Confidence intervals

---

## Pricing data pipeline

The automated collector uses [Scrapling](https://github.com/D4Vinci/Scrapling) with its standard HTTP session. It reads Tesla's publicly rendered location-page data, preserves the source evidence, and extracts member and non-member rates—including peak/off-peak values when Tesla publishes an explicit time-of-day price schedule. Schedule-derived prices are kept distinct from live quotes, and captured rates are checked against the project's pricing model for review signals.

Refresh workflows run a real Tesla-page preflight before collecting prices. HTTP access denials and rate limits are treated as blocks, not retried as if they were temporary errors; station cooldowns and a run-level circuit breaker protect the source. A successful proxy connection alone is not considered a successful price scrape. Scrapling's stealth-browser and challenge-solving features are not enabled.

## Full Scrapling toolkit

The repository includes Scrapling's concurrent spider framework, authorized proxy rotation for transient failures, bounded retries, AutoThrottle, robots.txt compliance, checkpoint-based pause/resume, streaming JSONL, and JSON/JSONL/CSV/XML exports. Optional terminal commands, an MCP server, and a project-specific Agent Skill are included. See [the Scrapling toolkit guide](docs/scrapling-toolkit.md).

The Tesla production collector remains standard HTTP and fail-closed: access denials (401/403/407/429) are not retried or rotated around. Crawl exports are raw evidence only; the existing Node price-validation pipeline remains the only path to canonical published observations.

## OCPI provider-published tariffs

CaughtaKWH now includes an OCPI 2.3.0 snapshot importer for charging providers that explicitly authorize access. It normalizes tariffs and connector references while preserving currency, tax treatment, effective dates, source timestamps, and time-of-use restrictions. OCPI rates remain provider-published terms—not independent Tesla observations—and are never automatically matched to Tesla stations. The provider adapter discovers authorized OCPI 2.3.0 endpoints, authenticates with the provider-issued credentials token, and imports paginated Locations and Tariffs. See [OCPI integration and import instructions](docs/ocpi-integration.md).

## Predict Cheaper Charging Windows

The prediction engine estimates:

- Lower-cost charging periods
- Historical average pricing
- 95% confidence intervals
- Best observed charging windows
- Freshness of observations

The more observations collected over time, the better the predictions become.

---

## Privacy Friendly

Location usage is optional.

Users can:

- Enter a ZIP code manually
- Use browser/device location
- Deny location permissions entirely

Location is only used to rank nearby chargers.

---

# Tech Stack

## Frontend

- React
- Vite
- Recharts
- Leaflet
- GitHub Pages

## Data Pipeline

- Node.js
- Scrapling HTTP fetcher and optional Spider framework
- GitHub Actions
- Optional local Scrapling MCP server and terminal shell

## Hosting

- Static GitHub Pages deployment
- Fully automated scheduled updates

---

# How the Data Pipeline Works

The update system:

1. Discovers Supercharger stations
2. Runs a real Tesla-page access preflight
3. Fetches publicly accessible Tesla location pages through Scrapling's standard HTTP session
4. Validates source content and member/non-member pricing in the Node pipeline
5. Stores validated historical observations
6. Builds prediction models
7. Syncs public JSON data and deploys to GitHub Pages

The project is intentionally designed without a traditional backend server.

---

# Project Structure

```text
/data
  stations.json
  predictions.json
  /history

/scripts
  discoverStations.mjs
  scrapePrices.mjs
  buildPredictions.mjs
  validateData.mjs
  syncPublicData.mjs

/.github/workflows
  update-data.yml
```

---

# Running Locally

## Install

```bash
npm install
```

## Install Scrapling

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements-scraping.txt
```

The production collector uses ordinary HTTP only. Browser dependencies are not installed in CI. For local browser-based MCP tools, run `scrapling install`.

## Start Development Server

```bash
npm run dev
```

## Run Full Data Update

```bash
npm run update:data
```

## Use the Scrapling toolkit

```bash
npm run scrape:crawl -- --limit 10 --format jsonl
npm run scrape:crawl -- --stream --format jsonl
npm run scrapling:help
npm run scrapling:shell
npm run scrapling:mcp
```

The crawler supports JSON, JSONL, CSV, and XML exports and resumes from its crawl checkpoint when rerun with the same crawl directory. See [docs/scrapling-toolkit.md](docs/scrapling-toolkit.md).

## Refresh A Local Area

For focused checks, refresh a smaller area instead of the whole United States catalog:

```bash
SCRAPE_ZIP=10001 SCRAPE_RADIUS_MILES=75 MAX_STATIONS=25 npm run scrape
```

You can also target coordinates or state/province batches:

```bash
SCRAPE_LAT=40.7128 SCRAPE_LNG=-74.0060 SCRAPE_RADIUS_MILES=75 MAX_STATIONS=25 npm run scrape
SCRAPE_STATES=CA,NV MAX_STATIONS=50 npm run scrape
SCRAPE_ROTATE_STATES=true SCRAPE_ROTATION_COUNT=1 MAX_STATIONS=75 npm run scrape
```

When Tesla returns an Akamai challenge or access-control response, the scraper does not treat that as a successful no-price result. It preserves the last successful price state, records the attempt separately, applies a 6/12/24/48/72-hour station cooldown, and opens a run-level circuit breaker after three consecutive blocks. HTTP 429 responses follow the same guarded path. Timeouts and retryable 5xx responses receive up to two bounded fetch attempts and are reported separately as transient failures. Missing pages are not sent through a browser render. The latest operational summary, including request timing and retry counts, is written to `data/scrape-health.json`.

To spend a run only on stations that still need usable price history:

```bash
SCRAPE_NEEDS_HISTORY=true MAX_STATIONS=25 npm run scrape
```

You can target one station while debugging:

```bash
SCRAPE_STATION_IDS=LakeGroveNYsupercharger MAX_STATIONS=1 npm run scrape
```

## Build Pricing Analytics

Pricing analytics become useful after repeated observations, not after one scrape. The `Pricing Pilot Panel` workflow refreshes a small station set every three hours so CaughtaKWH can measure:

- Whether prices actually change
- Member vs Non-Tesla spread
- Time-of-day movement
- Volatility and confidence
- Congestion fee changes

A station is treated as having usable history after at least three recent price observations. Ten recent observations across different times is a stronger target for cheaper-window modeling.

The pilot now recomputes the nearest 10 Superchargers around Lake Grove before every scheduled run. The current cluster is:

```text
LakeGroveNYsupercharger
26660                         # Centereach
56490                         # Smithtown
islandiasupercharger          # Islandia
HauppaugeNYsupercharger       # Hauppauge
401968                        # Commack
BayshoreNYsupercharger        # Bay Shore
NorthBabylonNYSupercharger    # North Babylon
shirleynysupercharger         # Shirley
MelvilleNYsupercharger        # Melville
```

Run `npm run pilot:lake-grove` to regenerate `data/pilot-lake-grove.json`. The current outer station is about 15.5 miles from Lake Grove. You can override the dynamic cluster by running the workflow manually with a comma-separated `station_ids` value. Once each station has roughly 10-30 observations, the neural and cheaper-window analytics become much more useful.

## Dynamic Pricing And Power Cost Context

CaughtaKWH observes public Tesla prices over time. It can detect price changes, member vs Non-Tesla spread, congestion fees, volatility, and time-of-day movement once a station has enough repeated observations.

It does not yet know true supply/demand elasticity. For that, the project would need stronger demand-side signals such as stall occupancy, queueing, session volume, or consistent utilization snapshots. If Tesla exposes availability or congestion consistently, CaughtaKWH can use those as proxy signals.

For Lake Grove, NY, the latest observed public prices are:

- Tesla/member: 43 cents/kWh
- Non-Tesla: 65 cents/kWh
- Congestion fee: up to 50 cents/min
- Member vs Non-Tesla spread: 22 cents/kWh

Commercial electricity benchmarks are useful context, not Tesla's actual site cost. For example:

- EIA March 2026 New York commercial average: 22.21 cents/kWh
- NYSERDA February 2026 New York statewide commercial average: 23.5 cents/kWh

Using the EIA March 2026 commercial benchmark, Lake Grove's public Tesla/member price is about 1.94x the statewide commercial average, and the Non-Tesla price is about 2.93x. That comparison does not include Tesla-specific demand charges, site rent, charger hardware, maintenance, network costs, taxes, demand-response programs, or idle/congestion policy.

Sources:

- EIA Electric Power Monthly Table 5.6.A: https://www.eia.gov/electricity/monthly/epm_table_grapher.php?lv=true&t=epmt_5_6_a
- NYSERDA Monthly Commercial Electricity Prices: https://www.nyserda.ny.gov/Energy-Prices/Electricity/Monthly-Avg-Electricity-Commercial

## Manually Refresh One Supercharger

To refresh one station locally:

```bash
SCRAPE_STATION_IDS=LakeGroveNYsupercharger MAX_STATIONS=1 npm run scrape
npm run predict
npm run sync:public
npm run build
git add data public/data
git commit -m "Refresh Lake Grove pricing"
git push origin main
```

To refresh one station from GitHub:

1. Go to Actions.
2. Open `Pricing Pilot Panel`.
3. Click `Run workflow`.
4. Set `station_ids` to the target station ID, such as `LakeGroveNYsupercharger`.
5. Run the workflow.

Canada and Mexico support can be enabled later by running discovery with:

```bash
DISCOVERY_COUNTRIES="United States,Canada,Mexico" npm run discover
```

## Build Production Site

```bash
npm run build
```

---

# Automated Updates

GitHub Actions automatically:

- Refreshes pricing data through Scrapling's standard HTTP transport
- Updates predictions
- Regenerates the public dashboard-health feed
- Writes dashboard improvement recommendations from real data
- Syncs public datasets
- Deploys the website


## Free-source station metadata and published pricing

CaughtaKWH does **not** require a paid DCFC Tracker API subscription or a `DCFC_API_KEY` to run its scheduled refresh. The paid DCFC Tracker API importer is not called by the workflow. Do not add a paid API secret just to make scheduled updates work.

The NLR / U.S. Department of Energy Alternative Fuels Data Center (AFDC) importer is an optional station-inventory and metadata supplement. It uses the NLR Developer Network API and publishes a separate `data/nlr-afdc-stations.json` snapshot, mirrored to `public/data/`. Configure the `NLR_API_KEY` Actions secret if you want this metadata feed; where AFDC lists a price, the importer also writes `data/listed-prices.json`, which the dashboard shows as “listed, not live”. It is never used as an observed price or in predictions.

For network-specific published pricing, use public network data only where it is genuinely accessible without a paid aggregator subscription. Keep the network's source label and source-update timestamp, preserve time-of-use rates when available, and state that a published rate reflects the last sync and may differ from the price charged at the charger. If a network does not expose a free, accessible public feed, mark that network's price unavailable rather than inventing a rate or requiring a paid key. The Tesla scraper and its existing historical price observations remain independent.

### NLR / AFDC metadata setup

1. Obtain an NLR Developer Network API key.
2. Add it as the GitHub Actions repository secret `NLR_API_KEY`.
3. Run the **Listed Prices** workflow, or locally run:

```bash
npm run import:nlr-afdc   # set NLR_STATES=NY,NJ to limit it to some states
```

The importer covers every US state, DC and Puerto Rico. It saves the previous snapshot to `data/backups/nlr-afdc-stations-previous.json` and dated price lists under `data/history/listed-prices/`. It only matches existing CaughtaKWH stations and does not treat missing records as proof that a charger has closed.

**Freshness:** preserve the source timestamp on each observation. CaughtaKWH's two-hour rule still applies before calling a price “current”; older prices should be labeled historical. Always advise drivers to verify the final rate in the charging network's official app or on the charger.

## Neural pricing model

`npm run predict` first trains a small feed-forward network from validated history and then rebuilds the public predictions. Its inputs include half-hour time, weekday, membership type, utilization when available, stall count, maximum power, congestion fees, coordinates, source type, and parser candidate density.

The model is deliberately guarded:

- Tesla and validated community reports remain the only sources of recorded prices.
- Neural output can flag a capture for review but never discards or invents an official observation.
- Holdout MAE must beat a membership-aware baseline before capture validation turns on.
- Neural price blending stays off until there are at least 200 examples, 5 priced stations, and 30 utilization-labeled examples.
- Model weights, coverage, activation state, and error metrics are published in `data/pricing-neural-model.json` and `reports/pricing-neural-model.md`.

Current optimization strategy:

- Daily rotating state/province refreshes
- Dynamic pricing checks run every 30 minutes because Tesla pricing can move on half-hour windows
- Full station discovery runs weekly so it does not block price refreshes
- Manual ZIP or coordinate scoped refreshes for local areas
- Smaller scrape batches to avoid slow Tesla page render passes piling up
- Pricing accordions are opened before extraction
- Daily dashboard improvement checks with `npm run improve:dashboard`
- Static asset synchronization

---

# Important Notes

## Tesla Is The Source Of Truth

CaughtaKWH is an analytics and observation platform.

Actual live pricing inside Tesla vehicles or the Tesla app may differ from:

- Historical observations
- Estimated windows
- Publicly visible pricing

Always verify pricing in Tesla’s ecosystem before charging.

---

# Roadmap

Planned improvements include:

- Broader Canada and Mexico rollout
- Better handling for Tesla anti-bot edge cases
- More stations with fresh price history
- Improved local refresh requests
- Occupancy-aware predictions
- Supercharger utilization modeling
- Community-submitted observations
- Better confidence scoring

---

# Contributing

Pull requests, ideas, and bug reports are welcome.

Suggested contribution areas:

- Scraper reliability
- UI polish
- Data visualization
- Prediction modeling
- Map improvements
- Performance optimization

---

# Disclaimer

CaughtaKWH is an independent project and is not affiliated with or endorsed by Tesla.

Tesla trademarks, vehicle names, and Supercharger branding belong to Tesla, Inc.



### DCFC Tracker methodology, provenance, and recovery backups

CaughtaKWH follows the same source-transparency principles described in [DCFC Tracker's methodology](https://dcfctracker.com/methodology):

- **Keep source layers separate.** DCFC Tracker is a supplemental feed, not a replacement for Tesla observations or CaughtaKWH's existing price history. Every imported snapshot identifies the source and links to the API documentation.
- **Preserve snapshots over time.** The importer stores a UTC-hour archive at `data/history/dcfc-tracker/` so source changes can be compared over time without generating a new archive file every 15-minute workflow run.
- **Keep a rollback copy.** Before a new valid snapshot replaces `data/dcfc-tracker.json`, the prior snapshot is saved to `data/backups/dcfc-tracker-previous.json`. The importer refuses to replace a priced snapshot with an unexpectedly empty or metadata-only result when the prior snapshot contains prices.
- **Treat missing data as unknown.** A missing/null price is not interpreted as free charging. A failed request, schema change, or no-match result should not be presented as a successful refresh.
- **Show provenance and freshness.** Preserve the source, source type, rate, and source update timestamp. CaughtaKWH's existing rule remains in effect: observations older than two hours are historical, not current.
- **Do not infer closures from missing records.** A station disappearing from a source feed is a source-data change, not proof the physical site has closed. Reconcile it against later snapshots before changing station status.
- **Verify before driving.** DCFC Tracker notes that published rates can lag the stall price; Tesla's app or in-vehicle navigation remains the operational source of truth.

These backups are versioned by the repository's existing automated data commit workflow. They are recovery and comparison snapshots, not a substitute for an independent off-repository backup. The API key remains in the GitHub Actions secret `DCFC_API_KEY` and is never written into snapshots.


## NLR / AFDC station metadata and backups

CaughtaKWH can use the [NLR Alternative Fuel Stations API](https://developer.nlr.gov/docs/transportation/alt-fuel-stations-v1/) to cross-check Tesla station inventory and metadata across the US. The API supplies station location, network, status, connector types, reported charging-port counts, access details, and source update/confirmation dates. It is an inventory/metadata source—not a real-time Tesla pricing feed—and must not be used to manufacture or overwrite price observations.

### Enable the feed

1. Sign up for an API key through the [NLR Developer Network](https://developer.nlr.gov/docs/).
2. Add a GitHub Actions repository secret named `NLR_API_KEY`.
3. The weekly **Listed Prices** workflow runs `npm run import:nlr-afdc`. It fails if the secret is missing.
4. To run locally, set `NLR_API_KEY` in your shell and run:

```bash
npm run import:nlr-afdc   # set NLR_STATES=NY,NJ to limit it to some states
```

### Source safeguards and recovery

- Writes a separately attributed `data/nlr-afdc-stations.json` snapshot and mirrors it through the existing public-data sync.
- Before replacing a prior snapshot, saves it to `data/backups/nlr-afdc-stations-previous.json`.
- Writes only when something changed, and archives the price list by date in `data/history/listed-prices/`. (`data/history/nlr-afdc-stations/` holds older full-snapshot archives.)
- Lists only plain “$X per kWh” prices at open sites; per-minute or free-text prices are skipped. AFDC does not say which Tesla rate applies.
- Matches records only to existing CaughtaKWH stations one-to-one by nearest coordinates within 0.5 miles (by unique name if coordinates are missing); the import itself does not add or delete stations. New stations come from supercharge.info through `npm run discover:new`, which the weekly workflow runs first. It also corrects outdated Tesla links.
- Fails closed on HTTP/auth/schema errors or zero matches so the last valid snapshot remains intact.
- Preserves NLR/AFDC status codes and source dates as reported. A status or missing record is a signal to investigate, not automatic proof that a charger has closed.
- Keeps the API key server-side; it is never written to the snapshot or frontend.
- Repository snapshots provide rollback/history, but are not independent off-site backups.

NLR's documented default rate limit is 1,000 requests per hour per key across its APIs; the importer makes a single station-list request per run. Confirm current availability and live pricing with the charging network before a trip.

