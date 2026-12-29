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
assert.equal(idle.sources.afdcListedPrices.listedStationCount, 0);\nassert.equal(idle.sources.ocpiPublishedTariffs.status, 'not_configured');\nassert.equal(idle.sources.ocpiPublishedTariffs.eligibleForCurrentPriceDisplay, false);\n\nconst ocpi = buildSourceHealth({ ocpi: { provider: { countryCode: 'US', partyId: 'ABC' }, tariffCount: 12, connectorLinkCount: 80, sourceFetchedAt: '2026-12-29T14:00:00Z', importedAt: '2026-12-29T14:02:00Z' } });\nassert.equal(ocpi.sources.ocpiPublishedTariffs.status, 'snapshot_available');\nassert.equal(ocpi.sources.ocpiPublishedTariffs.tariffCount, 12);\nassert.equal(ocpi.sources.ocpiPublishedTariffs.eligibleForPublishedTariffDisplay, true);\nassert.equal(ocpi.sources.ocpiPublishedTariffs.eligibleForCurrentPriceDisplay, false);\nassert.equal(ocpi.safeguards.neverPromoteOcpiTariffsToIndependentObservations, true);

console.log('Source provenance and fail-safe health tests passed.');
