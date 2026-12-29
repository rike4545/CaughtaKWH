import assert from 'node:assert/strict';
import { normalizeOcpiSnapshot } from './ocpiTariffs.mjs';
const baseTariff = {
  country_code: 'US', party_id: 'ABC', currency: 'USD', tax_included: true,
  last_updated: '2026-12-29T13:00:00Z',
  elements: [{ price_components: [{ type: 'ENERGY', price: 0.42, step_size: 1, vat: 8.875 }] }]
};
const snapshot = {
  ocpiVersion: '2.3.0', provider: { countryCode: 'US', partyId: 'ABC', name: 'Example CPO' },
  fetchedAt: '2026-12-29T14:00:00Z', sourceEndpoint: 'https://provider.example/ocpi/2.3.0?token=redacted',
  tariffs: [
    { ...baseTariff, id: 'energy-taxed' },
    { ...baseTariff, id: 'time-of-use', elements: [
      { price_components: [{ type: 'ENERGY', price: 0.32, step_size: 1 }], restrictions: { start_time: '00:00', end_time: '06:00' } },
      { price_components: [{ type: 'ENERGY', price: 0.48, step_size: 1 }] }
    ] },
    { ...baseTariff, id: 'energy-plus-session-fee', elements: [{ price_components: [
      { type: 'ENERGY', price: 0.4, step_size: 1 }, { type: 'FLAT', price: 1.5, step_size: 1 }
    ] }] },
    { ...baseTariff, id: 'tax-exclusive', tax_included: false },
    { ...baseTariff, id: 'minimum-session', min_price: { excl_vat: 2, incl_vat: 2 } }
  ],
  locations: [
    { id: 'loc-1', country_code: 'US', party_id: 'ABC', publish: true, last_updated: '2026-12-29T13:00:00Z',
      name: 'Example Station', address: '1 Main St', city: 'Example', country: 'USA', time_zone: 'America/New_York',
      coordinates: { latitude: 40.7, longitude: -73.9 },
      evses: [{ uid: 'evse-1', connectors: [
        { id: 'plug-1', tariff_ids: ['energy-taxed', 'time-of-use'] },
        { id: 'plug-2', tariff_ids: ['missing-tariff'] }
      ] }]
    },
    { id: 'private-loc', country_code: 'US', party_id: 'ABC', publish: false, last_updated: '2026-12-29T13:00:00Z', evses: [] }
  ]
};
const normalized = normalizeOcpiSnapshot(snapshot, { importedAt: '2026-12-29T14:01:00Z' });
assert.equal(normalized.tariffCount, 5);
assert.equal(normalized.locationCount, 1, 'unpublished locations must be excluded');
assert.equal(normalized.connectorLinkCount, 3);
assert.equal(normalized.provider.partyId, 'ABC');
assert.equal(normalized.tariffs[0].simpleEnergyRate, 0.42);
assert.equal(normalized.tariffs[0].elements[0].priceComponents[0].vatPercent, 8.875);
assert.equal(normalized.tariffs[0].comparableAsUnconditionalEnergyOnlyRate, true);
assert.equal(normalized.tariffs[1].simpleEnergyRate, null, 'object-shaped OCPI restrictions must not be discarded');
assert.deepEqual(normalized.tariffs[1].elements[0].restrictions, { start_time: '00:00', end_time: '06:00' });
assert.equal(normalized.tariffs[2].simpleEnergyRate, null);
assert.equal(normalized.tariffs[3].comparableAsUnconditionalEnergyOnlyRate, false);
assert.equal(normalized.tariffs[4].simpleEnergyRate, 0.42);
assert.equal(normalized.tariffs[4].comparableAsUnconditionalEnergyOnlyRate, false, 'minimum session prices prevent a simple kWh-only comparison');
assert.equal(normalized.connectorLinks[2].tariffKnown, false);
assert.equal(normalized.sourceEndpoint, 'https://provider.example/ocpi/2.3.0');
assert.equal(normalized.locations[0].timeZone, 'America/New_York');
assert.equal(normalized.safeguards.providerPublishedNotIndependentlyObserved, true);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, provider: { countryCode: 'USA', partyId: 'ABC' } }), /provider.countryCode/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, ocpiVersion: '2.2.1' }), /Only OCPI 2.3.0/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, sourceEndpoint: 'http://provider.example/ocpi' }), /must use HTTPS/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, sourceEndpoint: 'https://user:pass@provider.example/ocpi' }), /must not embed credentials/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, fetchedAt: undefined }), /fetchedAt/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, fetchedAt: '2026-02-30T14:00:00Z' }), /invalid calendar/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, tariffs: [{ ...baseTariff, id: 'bad', elements: [{ price_components: [{ type: 'ENERGY', price: -1, step_size: 1 }] }] }] }), /non-negative/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, tariffs: [{ ...baseTariff, id: 'bad', currency: 'US' }] }), /currency/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, tariffs: [{ ...baseTariff, id: 'bad', elements: [{ price_components: [{ type: 'UNKNOWN', price: 0.4, step_size: 1 }] }] }] }), /Unsupported/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, tariffs: [{ ...baseTariff, id: 'bad', elements: [{ price_components: [{ type: 'ENERGY', price: 0.4, step_size: 0 }] }] }] }), /step_size/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, tariffs: [{ ...baseTariff, id: 'bad', country_code: 'CA' }] }), /owner does not match/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, tariffs: [{ ...baseTariff, id: 'bad', tax_included: undefined }] }), /tax_included/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, tariffs: [snapshot.tariffs[0], snapshot.tariffs[0]] }), /Duplicate OCPI tariff id/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, locations: [{ id: 'bad', country_code: 'US', party_id: 'ABC', last_updated: '2026-12-29T13:00:00Z', evses: [] }] }), /publish boolean/);
console.log('OCPI tariff normalization tests passed.');
