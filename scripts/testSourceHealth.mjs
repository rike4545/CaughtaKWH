import assert from 'node:assert/strict';
import { buildSourceHealth } from './sourceHealth.mjs';

const blocked = buildSourceHealth({
  generatedAt: '2026-12-29T12:00:00.000Z',
  scrape: { generatedAt: '2026-12-29T11:55:00.000Z', attempted: 8, validPages: 0, blocked: 8, savedObservations: 0, savedHeadlinePrices: 0 },
  listedPrices: { generatedAt: '2026-12-28T00:00:00.000Z', prices: { a: { pricePerKwh: 0.55 } } }
});
assert.equal(blocked.summary.status, 'blocked');
assert.equal(blocked.sources.afdcListedPrices.status, 'available_reference_only');
assert.equal(blocked.sources.afdcListedPrices.eligibleForLivePriceDisplay, false);
assert.equal(blocked.sources.teslaFleetApi.eligibleForNetworkWideLivePriceDisplay, false);
assert.equal(blocked.sources.ocpiPublishedTariffs.status, 'not_configured');
assert.equal(blocked.safeguards.retainHistoricalObservationsWhenSourcesFail, true);

const captured = buildSourceHealth({
  scrape: { attempted: 10, validPages: 7, savedObservations: 5, savedHeadlinePrices: 4 },
  listedPrices: { prices: {} }
});
assert.equal(captured.summary.status, 'observations_saved');
assert.equal(captured.summary.liveTeslaPricesCaptured, 4);

const reachableWithoutPrices = buildSourceHealth({
  scrape: { attempted: 3, validPages: 3, savedObservations: 0, savedHeadlinePrices: 0 }
});
assert.equal(reachableWithoutPrices.summary.status, 'pages_reachable_no_price');

const idle = buildSourceHealth({});
assert.equal(idle.summary.status, 'not_attempted');
assert.equal(idle.sources.afdcListedPrices.listedStationCount, 0);

const ocpi = buildSourceHealth({
  generatedAt: '2026-12-29T15:00:00.000Z',
  ocpi: { provider: { countryCode: 'US', partyId: 'ABC' }, tariffCount: 3, connectorLinkCount: 4, sourceFetchedAt: '2026-12-29T14:00:00.000Z', importedAt: '2026-12-29T14:01:00.000Z' }
});
assert.equal(ocpi.sources.ocpiPublishedTariffs.status, 'snapshot_available');
assert.equal(ocpi.sources.ocpiPublishedTariffs.freshness, 'fresh');
assert.equal(ocpi.sources.ocpiPublishedTariffs.eligibleForCurrentPriceDisplay, false);
assert.equal(ocpi.safeguards.neverPromoteOcpiTariffsToIndependentObservations, true);
const staleOcpi = buildSourceHealth({
  generatedAt: '2026-12-29T15:00:00.000Z',
  ocpi: { provider: { countryCode: 'US', partyId: 'ABC' }, tariffCount: 3, sourceFetchedAt: '2026-12-27T00:00:00.000Z' }
});
assert.equal(staleOcpi.sources.ocpiPublishedTariffs.freshness, 'stale');

console.log('Source provenance and fail-safe health tests passed.');
