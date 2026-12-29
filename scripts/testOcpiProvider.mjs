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
  if (parsed.pathname.endsWith('/locations') && parsed.searchParams.get('offset') === '0') return makeResponse([{
    id: 'location-1', country_code: 'US', party_id: 'ABC', publish: true, last_updated: '2026-12-29T12:00:00Z',
    evses: [{ uid: 'evse-1', connectors: [{ id: 'connector-1', tariff_ids: ['tariff-1'] }] }]
  }], { 'X-Total-Count': '2', 'X-Limit': '1', Link: '<https://provider.example/ocpi/2.3.0/locations?offset=1&limit=1>; rel="next"' });
  if (parsed.pathname.endsWith('/locations') && parsed.searchParams.get('offset') === '1') return makeResponse([{
    id: 'location-2', country_code: 'US', party_id: 'ABC', publish: true, last_updated: '2026-12-29T12:00:00Z', evses: []
  }], { 'X-Total-Count': '2', 'X-Limit': '1' });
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
assert.equal(snapshot.locations.length, 2, 'the adapter follows an OCPI next-page Link');
assert.equal(snapshot.tariffs.length, 1);
assert.equal(calls.length, 5);
assert.ok(calls.every(call => call.options.headers.Authorization === expectedAuthorization));
assert.ok(calls.every(call => call.options.redirect === 'error'));
assert.ok(calls.every(call => call.options.signal instanceof AbortSignal));
assert.equal(new Set(calls.map(call => call.options.headers['X-Request-ID'])).size, calls.length);
assert.equal(new Set(calls.map(call => call.options.headers['X-Correlation-ID'])).size, 1);
await assert.rejects(() => fetchOcpiProviderSnapshot({
  versionsUrl: 'http://provider.example/versions', token: 'example-token',
  providerCountryCode: 'US', providerPartyId: 'ABC', fetchImpl
}), /HTTPS/);
await assert.rejects(() => fetchOcpiProviderSnapshot({
  versionsUrl: 'https://provider.example/versions', token: 'example-token',
  providerCountryCode: 'USA', providerPartyId: 'ABC', fetchImpl
}), /provider CPO identity/);
const oldVersionFetch = async () => makeResponse([{ version: '2.2.1', url: 'https://provider.example/ocpi/2.2.1' }]);
await assert.rejects(() => fetchOcpiProviderSnapshot({
  versionsUrl: 'https://provider.example/versions', token: 'example-token',
  providerCountryCode: 'US', providerPartyId: 'ABC', fetchImpl: oldVersionFetch
}), /does not advertise OCPI 2.3.0/);
const hostileFetch = async url => {
  const parsed = new URL(url);
  if (parsed.pathname === '/versions') return makeResponse([{ version: '2.3.0', url: 'https://provider.example/ocpi/2.3.0' }]);
  if (parsed.pathname === '/ocpi/2.3.0') return makeResponse({ version: '2.3.0', endpoints: [
    { identifier: 'locations', role: 'SENDER', url: 'https://provider.example/locations' },
    { identifier: 'tariffs', role: 'SENDER', url: 'https://provider.example/tariffs' }
  ] });
  if (parsed.pathname === '/locations') return makeResponse([], { 'X-Total-Count': '2', Link: '<https://attacker.example/collect>; rel="next"' });
  if (parsed.pathname === '/tariffs') return makeResponse([], { 'X-Total-Count': '0' });
  throw new Error('Unexpected request; credentials must not be forwarded to another origin.');
};
await assert.rejects(() => fetchOcpiProviderSnapshot({
  versionsUrl: 'https://provider.example/versions', token: 'example-token',
  providerCountryCode: 'US', providerPartyId: 'ABC', fetchImpl: hostileFetch
}), /changed origin/);
console.log('OCPI provider discovery, authentication and pagination tests passed.');
