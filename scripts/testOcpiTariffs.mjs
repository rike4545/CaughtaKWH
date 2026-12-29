import assert from 'node:assert/strict';
import { normalizeOcpiSnapshot } from './ocpiTariffs.mjs';
const snapshot = {
  ocpiVersion: '2.3.0', provider: { countryCode: 'US', partyId: 'ABC', name: 'Example CPO' }, fetchedAt: '2026-12-29T14:00:00Z', sourceEndpoint: 'https://provider.example/ocpi/2.3.0',
  tariffs: [
    { id: 'energy-taxed', currency: 'USD', tax_included: true, last_updated: '2026-12-29T13:00:00Z', elements: [{ price_components: [{ type: 'ENERGY', price: 0.42, step_size: 1 }] }] },
    { id: 'time-of-use', currency: 'USD', tax_included: true, last_updated: '2026-12-29T13:00:00Z', elements: [{ price_components: [{ type: 'ENERGY', price: 0.32, step_size: 1 }], restrictions: [{ start_time: '00:00', end_time: '06:00' }] }, { price_components: [{ type: 'ENERGY', price: 0.48, step_size: 1 }] }] },
    { id: 'energy-plus-session-fee', currency: 'USD', tax_included: true, last_updated: '2026-12-29T13:00:00Z', elements: [{ price_components: [{ type: 'ENERGY', price: 0.4, step_size: 1 }, { type: 'FLAT', price: 1.5, step_size: 1 }] }] },
    { id: 'tax-exclusive', currency: 'USD', tax_included: false, last_updated: '2026-12-29T13:00:00Z', elements: [{ price_components: [{ type: 'ENERGY', price: 0.39, step_size: 1 }] }] },
    { id: 'minimum-session', currency: 'USD', tax_included: true, min_price: { excl_vat: 2, incl_vat: 2 }, last_updated: '2026-12-29T13:00:00Z', elements: [{ price_components: [{ type: 'ENERGY', price: 0.39, step_size: 1 }] }] }
  ],
  locations: [{ id: 'loc-1', evses: [{ uid: 'evse-1', connectors: [{ id: 'plug-1', tariff_ids: ['energy-taxed', 'time-of-use'] }, { id: 'plug-2', tariff_ids: ['missing-tariff'] }] }] }]
};
const normalized = normalizeOcpiSnapshot(snapshot, { importedAt: '2026-12-29T14:01:00Z' });
assert.equal(normalized.tariffCount, 5);
assert.equal(normalized.connectorLinkCount, 3);
assert.equal(normalized.provider.partyId, 'ABC');
assert.equal(normalized.tariffs[0].simpleEnergyRate, 0.42);
assert.equal(normalized.tariffs[0].comparableAsUnconditionalEnergyOnlyRate, true);
assert.equal(normalized.tariffs[1].simpleEnergyRate, null);
assert.equal(normalized.tariffs[2].simpleEnergyRate, null);
assert.equal(normalized.tariffs[3].comparableAsUnconditionalEnergyOnlyRate, false);
assert.equal(normalized.tariffs[4].simpleEnergyRate, 0.39);
assert.equal(normalized.tariffs[4].comparableAsUnconditionalEnergyOnlyRate, false, 'minimum session prices prevent a simple kWh-only comparison');
assert.equal(normalized.connectorLinks[2].tariffKnown, false);
assert.equal(normalized.safeguards.providerPublishedNotIndependentlyObserved, true);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, provider: { countryCode: 'USA', partyId: 'ABC' } }), /provider.countryCode/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, ocpiVersion: '2.2.1' }), /Only OCPI 2.3.0/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, sourceEndpoint: 'http://provider.example/ocpi' }), /must use HTTPS/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, sourceEndpoint: 'https://user:pass@provider.example/ocpi' }), /must not embed credentials/);
assert.equal(normalized.sourceEndpoint, 'https://provider.example/ocpi/2.3.0');
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, tariffs: [{ id: 'bad', currency: 'USD', last_updated: '2026-12-29T13:00:00Z', elements: [{ price_components: [{ type: 'ENERGY', price: -1, step_size: 1 }] }] }] }), /non-negative/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, tariffs: [{ id: 'bad', currency: 'US', last_updated: '2026-12-29T13:00:00Z', elements: [{ price_components: [{ type: 'ENERGY', price: 0.4, step_size: 1 }] }] }] }), /currency/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, tariffs: [{ id: 'bad', currency: 'USD', last_updated: '2026-12-29T13:00:00Z', elements: [{ price_components: [{ type: 'UNKNOWN', price: 0.4, step_size: 1 }] }] }] }), /Unsupported/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, tariffs: [{ id: 'bad', currency: 'USD', last_updated: '2026-12-29T13:00:00Z', elements: [{ price_components: [{ type: 'ENERGY', price: 0.4, step_size: 0 }] }] }] }), /step_size/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, fetchedAt: undefined }), /requires fetchedAt/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, tariffs: [{ ...snapshot.tariffs[0], last_updated: undefined }] }), /requires last_updated/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, tariffs: [snapshot.tariffs[0], snapshot.tariffs[0]] }), /Duplicate OCPI tariff id/);
assert.throws(() => normalizeOcpiSnapshot({ ...snapshot, tariffs: [{ ...snapshot.tariffs[0], elements: [{ price_components: [{ type: 'CONSUMPTION', price: 0.1, step_size: 1 }] }] }] }), /Unsupported/);
console.log('OCPI tariff normalization tests passed.');
