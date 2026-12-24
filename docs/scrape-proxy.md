# Scrape proxy setup

Tesla's Supercharger pages are protected by Akamai bot detection, which blocks
requests coming from GitHub Actions runner IP ranges. Without a proxy, the
automated price scrapers almost always get an `access_controlled` result and
capture no prices — the dataset then depends entirely on crowdsourced reports.

Automated access is not guaranteed. Use an authorized egress route only if the
provider's terms and Tesla's terms permit this use, or use an approved pricing
data source. Do not rely on random free proxies to solve access-control blocks.

## How it's wired

`scripts/proxyPool.mjs` gathers proxy candidates from the env vars below,
health-checks them, and `scripts/scrapePrices.mjs` routes the Scrapling HTTP session through the active endpoint for each request.

| Variable | Purpose |
| --- | --- |
| `SCRAPE_PROXY` | A single proxy, e.g. `http://proxy.example.com:8080`. Credentials may be embedded (`http://user:pass@host:port`) or supplied separately. Bare `ip:port` is also accepted (assumed `http://`). |
| `SCRAPE_PROXY_LIST` | Multiple proxies, comma/space/newline separated. Used for rotation/failover. |
| `SCRAPE_PROXY_LIST_URL` | Optional URL returning plain `ip:port` lines, proxy URLs, or JSON. There is no default public list; set this only to a trusted source you are authorized to use. |
| `SCRAPE_PROXY_USERNAME` / `SCRAPE_PROXY_PASSWORD` | Optional shared credentials applied to every candidate (override any embedded in the URL). |
| `SCRAPE_PROXY_CHECK_URL` | Connectivity-check endpoint (default `https://api.ipify.org`). |
| `SCRAPE_PROXY_CHECK_TIMEOUT_MS` | Per-proxy check timeout (default `8000`). |
| `SCRAPE_PROXY_MAX_CANDIDATES` | Cap on candidates considered per run (default `25`). |
| `SCRAPE_PROXY_SKIP_CHECK` | `true` to skip health checks and use candidates as-is. |

When no candidates are configured, the scraper can otherwise fall back to the runner IP.
The scheduled workflow now runs a real Tesla-page preflight first and stops if no route
returns a usable page, so a blocked route is not mistaken for a successful refresh.

### Rotation and failover

This is what makes a free/public proxy list usable, since most entries are dead
or already blocked:

1. **At startup**, candidates are connectivity-checked one at a time; the first
   that responds is applied to fetch and used to launch the browser. Dead ones
   are skipped.
2. **Mid-run**, if Akamai blocks pile up to the circuit-breaker threshold
   (`AKAMAI_CIRCUIT_BREAKER`), the fetch route **rotates to the next healthy
   proxy** and the run continues, instead of stopping. The breaker only trips
   once every candidate is exhausted.

Scrapling is the default pricing transport. It reuses one HTTP session, receives
the current proxy on each request, and preserves the existing per-station
cooldowns, rate-limit handling, and run-level circuit breaker. There is no automatic
browser fallback; see [CloakBrowser transport](#cloakbrowser-transport-opt-in) for the
opt-in alternative.

Block detection, per-station cooldowns (`BLOCK_COOLDOWN_*`), and the run-level
circuit breaker all stay in effect regardless of the proxy. The run's
`data/scrape-health.json` records `transport.proxyPool` (`candidates`, `tried`,
`activeHost`) so you can see what happened.

## Important: browser-based proxy websites are not proxy endpoints

CroxyProxy, ProxySite.com, ProxyOrb, and IPFighter's free web-proxy pages are
websites that proxy a browsing session through their own page/interface. Their
homepage URLs are **not** HTTP(S) CONNECT proxy servers. Do not set
`SCRAPE_PROXY=https://www.croxyproxy.com` (or the other portal homepages):
the scraper's HTTP client and Playwright proxy setting require a real proxy
endpoint, and the code now rejects these known portal domains with a clear
warning instead of trying to use them.

If one of these providers offers a separate, documented proxy endpoint for
automated clients, use that endpoint only if its terms permit this use. Otherwise
configure a conventional HTTP(S)/CONNECT proxy service that explicitly supports
server-side automated requests, or use a permitted pricing-data source. The
browser-facing proxy portal itself cannot be plugged into this scraper as-is.

## Enabling it

1. Obtain a proxy endpoint. Residential/ISP proxies pass Akamai most reliably;
   shared datacenter IPs are frequently pre-blocked.
2. In the repo: **Settings → Secrets and variables → Actions → New repository
   secret** and add:
   - `SCRAPE_PROXY` (required)
   - `SCRAPE_PROXY_USERNAME` / `SCRAPE_PROXY_PASSWORD` (if not embedded in the URL)
3. That's it — the workflows already reference these secrets. The next
   scheduled run of **Dynamic Tesla Pricing Refresh**, **Pricing Pilot Panel**,
   and **Update Supercharger Price Data** will route through the proxy.

### IPLocate free proxy list

The default candidate source is [iplocate/free-proxy-list](https://github.com/iplocate/free-proxy-list), using its `protocols/http.txt` endpoint rather than `all-proxies.txt`. The all-proxies file includes SOCKS4/SOCKS5 entries, which this scraper's current proxy transport does not support. The HTTP-only endpoint is refreshed upstream about every 30 minutes.

Candidates are capped by `SCRAPE_PROXY_MAX_CANDIDATES` (default 25) and health-checked before use. To use a different source, set `SCRAPE_PROXY_LIST_URL`; set it to an empty value to disable the default list. Existing `SCRAPE_PROXY` and `SCRAPE_PROXY_LIST` entries retain priority.

**Security and reliability warning:** these are public, unauthenticated proxies operated by third parties. They can observe destination metadata and may be unreliable or malicious. Do not send credentials, cookies, or private data through them. The scraper should only use them for public pages; a successful connectivity check does not mean Tesla will serve a page. Scrapling is configured for ordinary HTTP fetching only; it does not launch stealth browsers or solve challenges. A free proxy list is experimental, not a guaranteed fix for blocked requests.

## Local setup

Install the pinned Python fetcher dependency before running the scraper or Proxy Doctor locally:

```bash
python3 -m pip install -r requirements-scraping.txt
npm ci
npm run scrape:proxy-test
```

By default the pricing pipeline uses Scrapling's standard HTTP `FetcherSession`. It does not enable stealth-browser mode, CAPTCHA solving, or challenge bypass. HTTP 403/429 responses remain access-control signals and trigger the existing cooldown/circuit-breaker behavior.

## CloakBrowser transport (opt-in)

[CloakBrowser](https://github.com/CloakHQ/CloakBrowser) is a patched Chromium that presents
itself as an ordinary browser to bot detection. It is off unless `SCRAPE_TRANSPORT=cloakbrowser`.
Turning it on is an operator decision: it works around automated-access controls, so check
Tesla's terms first.

- It does not change the IP. Tesla blocks by IP reputation, so expect to need a residential
  `SCRAPE_PROXY` as well.
- Cooldowns, the circuit breaker and `SCRAPE_DELAY_MS` apply unchanged. A 403/429 is still
  recorded as blocked, and challenges are not solved.
- Each run downloads a ~200 MB browser build, and pages use more proxy bandwidth than plain HTTP.

| Variable | Purpose |
| --- | --- |
| `SCRAPE_TRANSPORT` | `scrapling` (default) or `cloakbrowser`. In Actions, a repository **variable**. |
| `CLOAKBROWSER_LICENSE_KEY` | Required by CloakBrowser. In Actions, a repository **secret**. |
| `CLOAKBROWSER_HEADLESS` | `false` to show the window; needs a display. Default `true`. |
| `CLOAKBROWSER_TIMEOUT_SECONDS` | Page-load timeout. Default `45`. |

Try it with **Actions → Proxy Doctor**, transport `cloakbrowser`, before setting the repository
variable. Locally:

```bash
python3 -m pip install -r requirements-cloakbrowser.txt
SCRAPE_TRANSPORT=cloakbrowser CLOAKBROWSER_LICENSE_KEY=... npm run scrape:proxy-test
```

## Verifying

**Don't wait for a scheduled scrape to find out if your proxy works.** Connecting
to a proxy proves nothing about Akamai — a proxy can forward requests fine and
still be denied on every tesla.com page. Use the proxy doctor to test the real
thing directly:

- **One click:** Actions tab → **Proxy Doctor** → *Run workflow*. It reads the
  same `SCRAPE_PROXY*` secrets, fetches a sample of real Supercharger pages
  through each configured proxy, and prints a PASS/BLOCKED verdict per route. The
  run goes **red** when proxies are set but none gets past Akamai, so you get an
  unambiguous signal.
- **Locally:** `npm run scrape:proxy-test` (set `SCRAPE_PROXY` in your shell
  first). Tunables: `PROXY_TEST_SAMPLE` (pages per proxy, default 6),
  `PROXY_TEST_DELAY_MS`, `PROXY_TEST_INCLUDE_DIRECT`.

A `PASS` means Scrapling returned usable Supercharger pages (and, for priced
stations, extracted the embedded pricing) through that route. `BLOCKED` means Akamai is denying that IP; try a residential pool.
Running it with no proxy configured shows direct GitHub-Actions egress getting
blocked, which is the baseline a proxy has to beat.

You can also spot-check after a scheduled run via `data/stations.json`:

- `lastScrapeResult: "access_controlled"` → still being blocked (proxy IP is
  also flagged, or the proxy isn't being applied).
- `lastSuccessfulScrapeAt` populated, or `lastPriceCandidateCount > 0` → working.

## Cost and etiquette

Scrapes are rate-limited (`SCRAPE_DELAY_MS`) and capped per run
(`MAX_STATIONS` / `PRICE_SCRAPE_LIMIT`) to stay polite and keep proxy bandwidth
modest. Raising frequency or station counts increases proxy usage and the risk
of the proxy pool itself getting flagged — change those gradually.
