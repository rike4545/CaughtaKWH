import { readJson, writeJson, nowIso } from './lib.mjs';
import path from 'node:path';
import { buildListedPrices, matchStations } from './afdcStations.mjs';

const API = 'https://developer.nlr.gov/api/alt-fuel-stations/v1';
const apiKey = String(process.env.NLR_API_KEY || '').trim();
// "ALL" (the default) covers every US state plus DC and Puerto Rico.
const states = String(process.env.NLR_STATES || 'ALL')
  .split(',').map(value => value.trim().toUpperCase()).filter(Boolean);
const allStates = states.length === 1 && states[0] === 'ALL';

if (!apiKey) {
  console.error('NLR_API_KEY is required. Add it as a GitHub Actions secret; never expose it in browser code or public JSON.');
  process.exit(1);
}
if (!allStates && (!states.length || states.some(state => !/^[A-Z]{2}$/.test(state)))) {
  throw new Error('NLR_STATES must be ALL or a comma-separated list of two-letter state codes.');
}

const query = new URLSearchParams({
  api_key: apiKey,
  fuel_type: 'ELEC',
  ev_network: 'Tesla',
  country: 'US',
  status: 'all',
  limit: 'all'
});
if (!allStates) query.set('state', states.join(','));
const response = await fetch(`${API}.json?${query}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(120000) });
const body = await response.json().catch(() => ({}));
if (!response.ok) {
  const message = body?.errors?.join('; ') || body?.error || response.statusText || 'Unknown NLR API error';
  throw new Error(`NLR Alternative Fuel Stations API returned HTTP ${response.status}: ${message}`);
}
if (!Array.isArray(body.fuel_stations) || !Number.isFinite(Number(body.total_results))) {
  throw new Error('NLR API response did not match the expected Alternative Fuel Stations schema.');
}

const appStations = await readJson('data/stations.json', []);
if (!Array.isArray(appStations) || appStations.length === 0) {
  throw new Error('data/stations.json is empty or invalid; refusing to publish an unverified third-party station catalog.');
}
const inScope = body.fuel_stations.filter(station => station.fuel_type_code === 'ELEC'
  && String(station.ev_network || '').toLowerCase() === 'tesla'
  && (allStates || states.includes(String(station.state || '').toUpperCase())));
const matches = [];
for (const { app: matched, source: station } of matchStations(appStations, inScope)) {
  matches.push({
    appStationId: String(matched.id),
    nlrStationId: Number(station.id),
    name: station.station_name ?? null,
    network: station.ev_network ?? null,
    networkWebsite: station.ev_network_web ?? null,
    state: station.state ?? null,
    city: station.city ?? null,
    address: [station.street_address, station.city, station.state, station.zip].filter(Boolean).join(', '),
    zip: station.zip ?? null,
    latitude: typeof station.latitude === 'number' ? station.latitude : null,
    longitude: typeof station.longitude === 'number' ? station.longitude : null,
    statusCode: station.status_code ?? null,
    expectedDate: station.expected_date ?? null,
    accessCode: station.access_code ?? null,
    accessDaysTime: station.access_days_time ?? null,
    connectorTypes: Array.isArray(station.ev_connector_types) ? station.ev_connector_types : [],
    dcFastCount: station.ev_dc_fast_num ?? null,
    level2Count: station.ev_level2_evse_num ?? null,
    pricingDescription: station.ev_pricing ?? null,
    dateLastConfirmed: station.date_last_confirmed ?? null,
    sourceUpdatedAt: station.updated_at ?? null,
    geocodeStatus: station.geocode_status ?? null,
    facilityType: station.facility_type ?? null,
    sourceUrl: 'https://afdc.energy.gov/stations/'
  });
}
matches.sort((a, b) => String(a.state).localeCompare(String(b.state)) || String(a.name).localeCompare(String(b.name)));
if (matches.length === 0) {
  throw new Error('No NLR Tesla stations matched existing CaughtaKWH stations; refusing to replace the prior snapshot.');
}

const snapshot = {
  schemaVersion: 1,
  source: 'U.S. Department of Energy Alternative Fuels Data Center (AFDC) via NLR Developer Network',
  sourceUrl: 'https://developer.nlr.gov/docs/transportation/alt-fuel-stations-v1/',
  methodologyUrl: 'https://afdc.energy.gov/fuels/electricity_infrastructure.html',
  attribution: 'Station inventory and metadata from the Alternative Fuels Data Center. This feed is for station metadata and corroboration, not a real-time pricing source.',
  generatedAt: nowIso(),
  sourceDataUpdatedAt: body.last_updated ?? body.metadata?.last_updated ?? null,
  states,
  network: 'Tesla',
  queryTotalResults: Number(body.total_results),
  matchedStationCount: matches.length,
  stations: matches
};

const prices = buildListedPrices(matches);
const listedPrices = {
  schemaVersion: 1,
  source: snapshot.source,
  sourceUrl: 'https://afdc.energy.gov/stations/',
  note: 'Prices as listed by AFDC. Not live, and the source does not say which Tesla rate (member or non-member) applies.',
  generatedAt: snapshot.generatedAt,
  prices
};

const previous = await readJson('data/nlr-afdc-stations.json', null);
const previousPrices = await readJson('data/listed-prices.json', null);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// The national snapshot is several MB, so only write what actually changed.
if (!same(previous?.stations, matches) || !same(previous?.states, states)) {
  if (previous?.stations?.length > 0) await writeJson('data/backups/nlr-afdc-stations-previous.json', previous);
  await writeJson('data/nlr-afdc-stations.json', snapshot);
}
if (!same(previousPrices?.prices, prices)) {
  await writeJson('data/listed-prices.json', listedPrices);
  // Archive the small price list rather than the whole snapshot, for the same reason.
  await writeJson(path.join('data', 'history', 'listed-prices', `${snapshot.generatedAt.slice(0, 10)}.json`), listedPrices);
}
console.log(JSON.stringify({
  generatedAt: snapshot.generatedAt,
  sourceDataUpdatedAt: snapshot.sourceDataUpdatedAt,
  states,
  queryTotalResults: snapshot.queryTotalResults,
  matchedStationCount: snapshot.matchedStationCount,
  listedPriceCount: Object.keys(prices).length,
  source: snapshot.source
}, null, 2));
