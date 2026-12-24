// Pure helpers for the AFDC (US Department of Energy) station import. No I/O, so they can be unit tested.

const MAX_MATCH_MILES = 0.5;

const toNumber = value => value === null || value === undefined || value === '' ? NaN : Number(value);
const upper = value => String(value || '').toUpperCase();
const normalizeName = value => String(value || '').toLowerCase()
  .replace(/\bsupercharger\b/g, '')
  .replace(/[^a-z0-9]+/g, ' ').trim();

function milesBetween(aLat, aLng, bLat, bLng) {
  const rad = value => value * Math.PI / 180;
  const h = Math.sin(rad(bLat - aLat) / 2) ** 2
    + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(rad(bLng - aLng) / 2) ** 2;
  return 3958.7613 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

// Pair each AFDC site with at most one app station, closest pairs first. A price must never land
// on a neighbouring charger, so "any station within range" is not good enough. Names are only
// used when coordinates are missing, and only when exactly one station in the state has that name.
export function matchStations(appStations, sourceStations) {
  const byState = new Map();
  for (const app of appStations) {
    const entry = { app, lat: toNumber(app.lat ?? app.latitude), lng: toNumber(app.lng ?? app.longitude), name: normalizeName(app.name) };
    byState.set(upper(app.state), [...(byState.get(upper(app.state)) || []), entry]);
  }

  const pairs = [];
  for (const source of sourceStations) {
    const peers = byState.get(upper(source.state)) || [];
    const lat = toNumber(source.latitude), lng = toNumber(source.longitude);
    const name = normalizeName(source.station_name);
    for (const peer of peers) {
      if ([lat, lng, peer.lat, peer.lng].every(Number.isFinite)) {
        const miles = milesBetween(peer.lat, peer.lng, lat, lng);
        if (miles <= MAX_MATCH_MILES) pairs.push({ app: peer.app, source, miles });
      } else if (name && peer.name === name && peers.filter(other => other.name === name).length === 1) {
        pairs.push({ app: peer.app, source, miles: MAX_MATCH_MILES });
      }
    }
  }

  pairs.sort((a, b) => a.miles - b.miles);
  const usedApp = new Set(), usedSource = new Set(), matches = [];
  for (const { app, source } of pairs) {
    if (usedApp.has(app) || usedSource.has(source)) continue;
    usedApp.add(app);
    usedSource.add(source);
    matches.push({ app, source });
  }
  return matches;
}

// Accept only a plain "$0.59 per kWh". Per-minute rates, ranges and free text are skipped, not guessed at.
export function parseListedPrice(text) {
  const match = /^\$(\d+(?:\.\d+)?)\s*(?:per|\/)\s*kwh$/i.exec(String(text || '').trim());
  const price = match ? Number(match[1]) : NaN;
  return price >= 0.05 && price <= 2 ? price : null;
}

export function buildListedPrices(snapshotStations) {
  const prices = {};
  for (const station of snapshotStations) {
    const pricePerKwh = station.statusCode === 'E' ? parseListedPrice(station.pricingDescription) : null;
    if (pricePerKwh === null) continue;
    prices[station.appStationId] = { pricePerKwh, confirmedOn: station.dateLastConfirmed || null };
  }
  return prices;
}
