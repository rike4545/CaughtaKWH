# OCPI tariff integration

CaughtaKWH supports an **OCPI 2.3.0 snapshot ingestion format** for provider-authorized data. OCPI is an interoperability protocol, not a public price directory. A provider must authorize access and supply an endpoint/export and credentials through an appropriate secure integration.

## Current scope

- Normalize provider identity, tariff IDs, currencies, tax treatment, effective dates, `last_updated`, tariff elements, price components, restrictions, and connector-to-tariff links.
- Preserve energy, time, flat, parking, and other supported component types without silently converting unlike billing dimensions into a single kWh rate.
- Expose a simple comparable energy rate only when a tariff has exactly one unrestricted ENERGY component and explicitly states that tax is included.
- Preserve source fetch time separately from tariff `last_updated`.
- Keep OCPI-published tariffs separate from Tesla page observations, community reports, AFDC listed reference prices, and model predictions.
- Do not infer that a provider's location or EVSE is a Tesla Supercharger. Station identity mapping requires a separately reviewed mapping with evidence.

## Import a provider snapshot

```bash
OCPI_INPUT=/secure/path/provider-snapshot.json npm run import:ocpi
```

The input is a CaughtaKWH snapshot envelope containing the provider identity, the OCPI version (`2.3.0`), a fetch timestamp, and the provider's `locations` and `tariffs` module records. The default input path is `data/ocpi/provider-snapshot.json`; the default normalized output is `data/ocpi-tariffs.json`. The optional source endpoint is stored as an HTTPS origin/path only; query strings and fragments are discarded. Do not commit access tokens, credentials objects, or private session/CDR data. Keep secrets in an authorized secret store and never include them in snapshots.

Example input (trimmed):

```json
{
  "ocpiVersion": "2.3.0",
  "provider": { "countryCode": "US", "partyId": "ABC", "name": "Example CPO" },
  "fetchedAt": "2026-12-29T14:00:00Z",
  "sourceEndpoint": "https://provider.example/ocpi/2.3.0",
  "locations": [{ "id": "location-1", "evses": [{ "uid": "evse-1", "connectors": [{ "id": "connector-1", "tariff_ids": ["tariff-1"] }] }] }],
  "tariffs": [{ "id": "tariff-1", "currency": "USD", "tax_included": true, "last_updated": "2026-12-29T13:00:00Z", "elements": [{ "price_components": [{ "type": "ENERGY", "price": 0.42, "step_size": 1 }] }] }]
}
```

## Pricing interpretation safeguards

OCPI tariffs can include energy, time, flat-session, parking, and other components, plus time/day/volume restrictions and effective dates. These are not necessarily interchangeable with a single `$/kWh` figure. CaughtaKWH retains the full normalized structure and does not flatten restricted or composite tariffs.

A tax-exclusive energy price is not presented as a final comparable charging price. Dynamic tariffs, currency conversion, taxes assessed at checkout, idle/congestion fees, and provider-specific billing behavior need explicit handling before a final customer-cost comparison is possible.

The importer does not fetch network endpoints or authenticate to providers yet. It processes a provider-authorized snapshot supplied by the operator/integration owner. The existing Tesla collector remains independent; OCPI does not grant Tesla network access or bypass Tesla's public-page access controls.

## Upstream references

- [OCPI specification](https://github.com/ocpi/ocpi)
- [OCPI 2.3.0 Tariffs module](https://github.com/ocpi/ocpi/blob/2.3.0/release/core/mod_tariffs.asciidoc)
- [OCPI 2.3.0 Locations module](https://github.com/ocpi/ocpi/blob/2.3.0/release/core/mod_locations.asciidoc)
- [OCPI tool](https://github.com/ocpi/ocpi-tool) — an upstream export utility/proof of concept; not used as a production runtime dependency.
