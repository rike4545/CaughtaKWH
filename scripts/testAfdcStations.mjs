import assert from 'node:assert/strict';
import { buildListedPrices, matchStations, parseListedPrice } from './afdcStations.mjs';

assert.equal(parseListedPrice('$0.59 per kWh'), 0.59);
assert.equal(parseListedPrice(' $0.4/kWh '), 0.4);
for (const text of [null, '', 'Free', '$0.38 per minute', '$0.40-$0.60 per kWh', '$0.40 per kWh; $1 idle', '$0 per kWh', '$59 per kWh']) {
  assert.equal(parseListedPrice(text), null, `Should skip ${text}`);
}

const app = (id, lat, lng, extra = {}) => ({ id, name: id, state: 'NJ', lat, lng, ...extra });
const source = (id, latitude, longitude, extra = {}) => ({ id, station_name: `S${id}`, state: 'NJ', latitude, longitude, ...extra });
const ids = matches => Object.fromEntries(matches.map(match => [match.source.id, match.app.id]));

// Two chargers within half a mile: each AFDC site goes to its nearest one, whatever the list order.
const near = [app('a', 40.000, -74), app('b', 40.004, -74)];
assert.deepEqual(ids(matchStations(near, [source(1, 40.0041, -74), source(2, 40.0001, -74)])), { 1: 'b', 2: 'a' });
// One charger, two AFDC sites: only the closest is kept.
assert.deepEqual(ids(matchStations([near[0]], [source(1, 40.004, -74), source(2, 40.0001, -74)])), { 2: 'a' });
assert.equal(matchStations(near, [source(1, 40.1, -74)]).length, 0, 'Too far away');
assert.equal(matchStations(near, [source(1, 40, -74, { state: 'NY' })]).length, 0, 'Different state');
// A shared name never beats distance, and is only a fallback when unambiguous.
assert.equal(matchStations([app('Wawa', 41, -74)], [source(1, 40, -74, { station_name: 'Wawa Supercharger' })]).length, 0);
const unplaced = id => app(id, null, null, { name: 'Wawa Supercharger' });
const wawa = source(1, 40, -74, { station_name: 'Wawa' });
assert.deepEqual(ids(matchStations([unplaced('x')], [wawa])), { 1: 'x' });
assert.equal(matchStations([unplaced('x'), unplaced('y')], [wawa]).length, 0);

const row = (appStationId, pricingDescription, statusCode = 'E') => ({ appStationId, pricingDescription, statusCode, dateLastConfirmed: '2026-10-13' });
assert.deepEqual(buildListedPrices([row('1', '$0.59 per kWh'), row('2', null), row('3', '$0.59 per kWh', 'P')]),
  { 1: { pricePerKwh: 0.59, confirmedOn: '2026-10-13' } });
console.log('AFDC station matching and listed-price tests passed.');
