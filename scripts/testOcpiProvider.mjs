import assert from 'node:assert/strict';
import { fetchOcpiProviderSnapshot, ocpiAuthorization } from './ocpiProvider.mjs';

const expectedAuthorization = 'Token ' + Buffer.from('example-token\n', 'utf8').toString('base64');
assert.equal(ocpiAuthorization('example-token'), expectedAuthorization);
assert.throws(() => ocpiAuthorization(' '), /required/);
const calls = [];
const makeResponse = (data, headers = {}) => ({
  ok: true, status: 200, headers: new Headers(headers),
  async text() { return JSON.stringify({ status_code: 1000, data }); }
});
const fetchImpl = async (url, options) => {
  calls.push({ url: String(url), options });
  const parsed = new URL(url);
  if (parsed.pathname === '/versions') return makeResponse([{ version: '2.3.0', url: 'https://provider.example/ocpi/2.3.0' }]);
  if (parsed.pathname === '/ocpi/2.3.0') return makeResponse({ version: '2.3.0', endpoints: [
    { identifier: 'locations', role: 'SENDER', url: 'https://provider.example/ocpi/2.3.0/locations' },
    { identifier: 'tariffs', role: 'SENDER', url: 'https://provider.example/ocpi/2.3.0/tariffs' }
  ] });
  if (parsed.pathname.endsWith('/locations')) return makeResponse([{
    id: 'location-1', country_code: 'US', party_id: 'ABC', publish: true, last_updated: '2026-12-29T12:00:00Z',
    evses: [{ uid: 'evse-1', connectors: [{ id: 'connector-1', tariff_ids: ['tariff-1'] }] }]
  }], { 'X-Total-Count': '1', 'X-Limit': '100' });
  if (parsed.pathname.endsWith('/tariffs')) return makeResponse([{
    id: 'tariff-1', country_code: 'US', party_id: 'ABC', currency: 'USD', tax_included: true,
    last_updated: '2026-12-29T12:00:00Z',
    elements: [{ price_components: [{ type: 'ENERGY', price: 0.42, step_size: 1 }] }]
  }], { 'X-Total-Count': '1', 'X-Limit': '100' });
  throw new Error('Unexpected URL ' + url);
};
const snapshot = await fetchOcpiProviderSnapshot({
  versionsUrl: 'https://provider.example/versions', token: 'example-token',
  providerCountryCode: 'US', providerPartyId: 'ABC', providerName: 'Example CPO',
  fetchImpl, fetchedAt: '2026-12-29T12:01:00Z'
});
assert.equal(snapshot.ocpiVersion, '2.3.0');
assert.equal(snapshot.locations.length, 1);
assert.equal(snapshot.tariffs.length, 1);
assert.equal(calls.length, 4);
assert.ok(calls.every(call => call.options.headers.Authorization === expectedAuthorization));
assert.ok(calls.every(call => call.options.redirect === 'error'));
assert.equal(new Set(calls.map(call => call.options.headers['X-Request-ID'])).size, calls.length);
assert.equal(new Set(calls.map(call => call.options.headers['X-Correlation-ID'])).size, 1);
assert.throws(() => fetchOcpiProviderSnapshot({
  versionsUrl: 'http://provider.example/versions', token: 'example-token',
  providerCountryCode: 'US', providerPartyId: 'ABC', fetchImpl
}), /HTTPS/);
assert.throws(() => fetchOcpiProviderSnapshot({
  versionsUrl: 'https://provider.example/versions', token: 'example-token',
  providerCountryCode: 'USA', providerPartyId: 'ABC', fetchImpl
}), /provider CPO identity/);
console.log('OCPI provider discovery, authentication and pagination tests passed.');
