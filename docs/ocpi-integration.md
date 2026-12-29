# OCPI tariff integration

CaughtaKWH supports OCPI 2.3.0 provider-published tariff ingestion. OCPI is an interoperability protocol, not a public price directory. A CPO or authorized roaming provider must explicitly grant access and supply credentials.

## What is implemented

- Discover the provider's OCPI 2.3.0 version endpoint and sender endpoints for Locations and Tariffs.
- Authenticate requests using the OCPI 2.3.0 Base64 credentials-token format.
- Send per-request `X-Request-ID` and a shared `X-Correlation-ID`.
- Follow OCPI pagination links and total-count headers with origin checks, bounded pages, record limits, response-size limits, and request timeouts.
- Normalize provider identity, location/EVSE/connector identity, tariff IDs, currencies, tax treatment, effective dates, `last_updated`, VAT, tariff elements, price components, restrictions, and connector-to-tariff links.
- Exclude Locations with `publish: false`.
- Expose a comparable energy-only rate only when there is exactly one unrestricted ENERGY component, taxes are included, and there are no session price bounds.
- Keep OCPI tariffs separate from Tesla page observations, community reports, AFDC listed references, and model predictions.

No provider is configured in this repository by default. No Tesla OCPI participation or Tesla tariff endpoint is assumed. No OCPI location or EVSE is automatically matched to a Tesla station.

## Authorized live provider sync

Set these environment variables locally or in an approved secret store:

| Variable | Purpose |
|---|---|
| `OCPI_VERSIONS_URL` | Provider's HTTPS OCPI versions endpoint |
| `OCPI_TOKEN` | Credentials token issued to the authorized CaughtaKWH integration |
| `OCPI_PROVIDER_COUNTRY_CODE` | Provider CPO country code, two uppercase letters |
| `OCPI_PROVIDER_PARTY_ID` | Provider CPO party ID, three uppercase alphanumeric characters |
| `OCPI_PROVIDER_NAME` | Optional display name |
| `OCPI_OUTPUT` | Optional output path inside this repository |

Then run:

```bash
OCPI_VERSIONS_URL=https://provider.example/ocpi/versions \
OCPI_TOKEN='[provider-issued-token]' \
OCPI_PROVIDER_COUNTRY_CODE=US \
OCPI_PROVIDER_PARTY_ID=ABC \
npm run sync:ocpi
```

The adapter requests OCPI 2.3.0 only and fails closed if the provider does not advertise it. It discovers the sender endpoints from the version-details response rather than assuming endpoint paths. It reads only Locations and Tariffs; it does not fetch Sessions or CDRs.

OCPI 2.3.0 specifies the Authorization value as `Token ` followed by Base64-encoded UTF-8 credentials token bytes including a trailing newline. The adapter does not attempt legacy token formats or retry authentication failures. It does not follow HTTP redirects. Pagination links must remain on the advertised module endpoint's origin before credentials are sent.

Keep credentials out of source control, snapshot files, logs, issue text, and public artifacts. Do not place a live token in a shell command that will be retained in shell history; prefer an environment manager or secret store.

## Import a provider snapshot

For an operator-supplied export or offline fixture:

```bash
OCPI_INPUT=/secure/path/provider-snapshot.json npm run import:ocpi
```

The snapshot envelope contains `ocpiVersion`, `provider`, `fetchedAt`, `locations`, and `tariffs`. The default input path is `data/ocpi/provider-snapshot.json`; the default normalized output is `data/ocpi-tariffs.json`. The optional `sourceEndpoint` is stored as an HTTPS origin/path only; query strings and fragments are discarded.

A minimal valid snapshot has explicit CPO ownership, publication status, and source timestamps:

```json
{
  "ocpiVersion": "2.3.0",
  "provider": { "countryCode": "US", "partyId": "ABC", "name": "Example CPO" },
  "fetchedAt": "2026-12-29T14:00:00Z",
  "sourceEndpoint": "https://provider.example/ocpi/2.3.0",
  "locations": [{ "id": "location-1", "country_code": "US", "party_id": "ABC", "publish": true, "last_updated": "2026-12-29T13:00:00Z", "evses": [{ "uid": "evse-1", "connectors": [{ "id": "connector-1", "tariff_ids": ["tariff-1"] }] }] }],
  "tariffs": [{ "id": "tariff-1", "country_code": "US", "party_id": "ABC", "currency": "USD", "tax_included": true, "last_updated": "2026-12-29T13:00:00Z", "elements": [{ "price_components": [{ "type": "ENERGY", "price": 0.42, "step_size": 1 }] }] }]
}
```

## Pricing interpretation safeguards

OCPI tariff dimensions include ENERGY, TIME, FLAT, and PARKING_TIME. A tariff can combine dimensions and apply object-shaped restrictions for time of day, dates, weekdays, energy quantity, power, current, duration, reservation state, and other conditions. These cannot safely be flattened into a universal `$/kWh` rate. VAT is carried separately from the tariff-level `tax_included` flag.

A tax-exclusive energy price is not a final comparable charging price. Dynamic tariffs, currency conversion, taxes assessed at checkout, idle/congestion fees, and provider-specific billing behavior need explicit handling before customer-cost comparisons are possible. The importer preserves tariff components and does not calculate a complete final session cost.

The output records the provider's published tariff and source fetch time. It is not an independent price observation and does not prove that a tariff was applied to a particular vehicle or charging session. A fresh provider fetch, confirmed station identity mapping, and tariff applicability evaluation are prerequisites for any current-price comparison.

## Upstream references

- [OCPI specification](https://github.com/ocpi/ocpi)
- [OCPI 2.3.0 Tariffs module](https://github.com/ocpi/ocpi/blob/2.3.0/release/core/mod_tariffs.asciidoc)
- [OCPI 2.3.0 Locations module](https://github.com/ocpi/ocpi/blob/2.3.0/release/core/mod_locations.asciidoc)
- [OCPI 2.3.0 OpenAPI specification](https://ocpi.github.io/openapi-specification/ocpi/2.3.0/)
- [OCPI tool](https://github.com/ocpi/ocpi-tool) is an upstream CPO-side export utility/proof of concept; it is not a production dependency here.
