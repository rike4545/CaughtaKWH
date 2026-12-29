const ISO_CURRENCY = /^[A-Z]{3}$/;
const PRICE_COMPONENT_TYPES = new Set(['ENERGY', 'FLAT', 'PARKING_TIME', 'TIME']);

function asDate(value, field) {
  if (value == null) return null;
  const match = typeof value === 'string'
    ? value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|([+-])(\d{2}):(\d{2}))$/)
    : null;
  if (!match) throw new Error('Invalid OCPI ' + field + ': expected an ISO-8601 date-time.');
  const [, year, month, day, hour, minute, second, , , offsetHour, offsetMinute] = match;
  const calendar = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (calendar.getUTCFullYear() !== Number(year) || calendar.getUTCMonth() !== Number(month) - 1 || calendar.getUTCDate() !== Number(day)
    || Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59
    || (offsetHour != null && (Number(offsetHour) > 23 || Number(offsetMinute) > 59))
    || Number.isNaN(Date.parse(value))) throw new Error('Invalid OCPI ' + field + ': invalid calendar or time value.');
  return new Date(value).toISOString();
}

function safeSourceEndpoint(value) {
  if (value == null) return null;
  let parsed;
  try { parsed = new URL(value); } catch { throw new Error('Invalid OCPI sourceEndpoint URL.'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error('OCPI sourceEndpoint must use HTTPS and must not embed credentials.');
  return parsed.origin + parsed.pathname;
}

function finiteNonNegative(value, field) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new Error('Invalid OCPI ' + field + ': expected a finite non-negative number.');
  return value;
}

function normalizeElement(element, index) {
  if (!element || typeof element !== 'object' || Array.isArray(element) || !Array.isArray(element.price_components) || element.price_components.length === 0) {
    throw new Error('OCPI tariff element ' + index + ' must contain price_components.');
  }
  if (element.restrictions != null && (typeof element.restrictions !== 'object' || Array.isArray(element.restrictions))) {
    throw new Error('OCPI tariff restrictions must be an object.');
  }
  const restrictions = element.restrictions == null ? null : structuredClone(element.restrictions);
  const priceComponents = element.price_components.map((component, componentIndex) => {
    if (!component || !PRICE_COMPONENT_TYPES.has(component.type)) throw new Error('Unsupported OCPI price component type at element ' + index + ', component ' + componentIndex + '.');
    const price = finiteNonNegative(component.price, 'price component price');
    if (!Number.isInteger(component.step_size) || component.step_size <= 0) throw new Error('Invalid OCPI step_size: expected a positive integer.');
    if (component.vat != null && (typeof component.vat !== 'number' || !Number.isFinite(component.vat) || component.vat < 0 || component.vat > 100)) {
      throw new Error('Invalid OCPI price component vat percentage.');
    }
    return { type: component.type, price, stepSize: component.step_size, ...(component.vat == null ? {} : { vatPercent: component.vat }) };
  });
  return { restrictions, priceComponents };
}

function normalizeLocation(location, index) {
  if (!location || typeof location !== 'object' || Array.isArray(location) || typeof location.id !== 'string' || !location.id.trim()) {
    throw new Error('OCPI location ' + index + ' requires a non-empty id.');
  }
  if (typeof location.publish !== 'boolean') throw new Error('OCPI location ' + location.id + ' requires an explicit publish boolean.');
  if (!/^[A-Z]{2}$/.test(location.country_code ?? '') || !/^[A-Z0-9]{3}$/.test(location.party_id ?? '')) {
    throw new Error('OCPI location ' + location.id + ' requires country_code and party_id.');
  }
  if (!location.publish) return null;
  if (!location.last_updated) throw new Error('OCPI location ' + location.id + ' requires last_updated.');
  const evses = Array.isArray(location.evses) ? location.evses : [];
  return {
    id: location.id, countryCode: location.country_code, partyId: location.party_id,
    name: location.name ?? null, address: location.address ?? null, city: location.city ?? null,
    postalCode: location.postal_code ?? null, state: location.state ?? null, country: location.country ?? null,
    coordinates: location.coordinates ? structuredClone(location.coordinates) : null,
    timeZone: location.time_zone ?? null, publish: true,
    lastUpdated: asDate(location.last_updated, 'location.last_updated'),
    evses: evses.filter(evse => evse && typeof evse.uid === 'string').map(evse => ({
      uid: evse.uid, evseId: evse.evse_id ?? null, status: evse.status ?? null,
      lastUpdated: asDate(evse.last_updated, 'evse.last_updated'),
      connectors: (Array.isArray(evse.connectors) ? evse.connectors : [])
        .filter(connector => connector && typeof connector.id === 'string')
        .map(connector => ({
          id: connector.id, standard: connector.standard ?? null, format: connector.format ?? null,
          powerType: connector.power_type ?? null, maxVoltage: connector.max_voltage ?? null,
          maxAmperage: connector.max_amperage ?? null, maxElectricPower: connector.max_electric_power ?? null,
          tariffIds: Array.isArray(connector.tariff_ids) ? [...new Set(connector.tariff_ids.filter(id => typeof id === 'string'))] : []
        }))
    }))
  };
}

export function normalizeOcpiSnapshot(snapshot, { importedAt = new Date().toISOString() } = {}) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) throw new Error('OCPI snapshot must be an object.');
  if (snapshot.ocpiVersion !== '2.3.0') throw new Error('Only OCPI 2.3.0 snapshots are currently supported.');
  const provider = snapshot.provider;
  if (!provider || typeof provider !== 'object' || !/^[A-Z]{2}$/.test(provider.countryCode ?? '') || !/^[A-Z0-9]{3}$/.test(provider.partyId ?? '')) {
    throw new Error('OCPI snapshot requires provider.countryCode and provider.partyId.');
  }
  if (!Array.isArray(snapshot.tariffs) || !Array.isArray(snapshot.locations)) throw new Error('OCPI snapshot requires tariffs and locations arrays.');
  const sourceFetchedAt = asDate(snapshot.fetchedAt, 'fetchedAt');
  if (!sourceFetchedAt) throw new Error('OCPI snapshot requires fetchedAt so source freshness can be assessed.');
  const tariffs = new Map();
  for (const tariff of snapshot.tariffs) {
    if (!tariff || typeof tariff.id !== 'string' || !tariff.id.trim()) throw new Error('Every OCPI tariff requires a non-empty id.');
    if (tariffs.has(tariff.id)) throw new Error('Duplicate OCPI tariff id: ' + tariff.id);
    if (tariff.country_code !== provider.countryCode || tariff.party_id !== provider.partyId) throw new Error('OCPI tariff ' + tariff.id + ' owner does not match the snapshot provider.');
    if (!Array.isArray(tariff.elements) || tariff.elements.length === 0) throw new Error('OCPI tariff ' + tariff.id + ' has no elements.');
    if (typeof tariff.currency !== 'string' || !ISO_CURRENCY.test(tariff.currency)) throw new Error('Invalid OCPI tariff currency.');
    if (typeof tariff.tax_included !== 'boolean') throw new Error('OCPI tariff ' + tariff.id + ' requires tax_included.');
    if (!tariff.last_updated) throw new Error('OCPI tariff ' + tariff.id + ' requires last_updated.');
    const startDateTime = asDate(tariff.start_date_time, 'start_date_time');
    const endDateTime = asDate(tariff.end_date_time, 'end_date_time');
    if (startDateTime && endDateTime && Date.parse(endDateTime) <= Date.parse(startDateTime)) throw new Error('OCPI tariff ' + tariff.id + ' has an invalid effective date range.');
    const elements = tariff.elements.map(normalizeElement);
    const onlyUnrestrictedEnergy = elements.length === 1
      && (!elements[0].restrictions || Object.keys(elements[0].restrictions).length === 0)
      && elements[0].priceComponents.length === 1
      && elements[0].priceComponents[0].type === 'ENERGY';
    const simpleEnergyRate = onlyUnrestrictedEnergy ? elements[0].priceComponents[0].price : null;
    const hasSessionPriceBounds = tariff.min_price != null || tariff.max_price != null;
    tariffs.set(tariff.id, {
      id: tariff.id, currency: tariff.currency, type: tariff.type ?? null, taxIncluded: tariff.tax_included,
      preauthorizeAmount: tariff.preauthorize_amount == null ? null : finiteNonNegative(tariff.preauthorize_amount, 'preauthorize_amount'),
      minPrice: tariff.min_price == null ? null : structuredClone(tariff.min_price),
      maxPrice: tariff.max_price == null ? null : structuredClone(tariff.max_price),
      tariffAltText: tariff.tariff_alt_text == null ? null : structuredClone(tariff.tariff_alt_text),
      tariffAltUrl: tariff.tariff_alt_url ?? null,
      energyMix: tariff.energy_mix == null ? null : structuredClone(tariff.energy_mix),
      startDateTime, endDateTime, lastUpdated: asDate(tariff.last_updated, 'last_updated'),
      elements, simpleEnergyRate,
      comparableAsUnconditionalEnergyOnlyRate: simpleEnergyRate !== null && tariff.tax_included === true && !hasSessionPriceBounds
    });
  }
  const locations = snapshot.locations.map(normalizeLocation).filter(Boolean);
  const locationIds = new Set();
  for (const location of locations) {
    if (locationIds.has(location.id)) throw new Error('Duplicate OCPI location id: ' + location.id);
    locationIds.add(location.id);
    if (location.countryCode !== provider.countryCode || location.partyId !== provider.partyId) throw new Error('OCPI location ' + location.id + ' owner does not match the snapshot provider.');
  }
  const connectorLinks = [];
  for (const location of locations) for (const evse of location.evses) for (const connector of evse.connectors) {
    for (const tariffId of connector.tariffIds) connectorLinks.push({
      locationId: location.id, evseUid: evse.uid, connectorId: connector.id,
      tariffId, tariffKnown: tariffs.has(tariffId)
    });
  }
  return {
    schemaVersion: 1, standard: 'OCPI', ocpiVersion: snapshot.ocpiVersion,
    provider: { countryCode: provider.countryCode, partyId: provider.partyId, name: provider.name ?? null },
    importedAt: asDate(importedAt, 'importedAt'), sourceFetchedAt,
    sourceEndpoint: safeSourceEndpoint(snapshot.sourceEndpoint),
    locationCount: locations.length, tariffCount: tariffs.size, connectorLinkCount: connectorLinks.length,
    locations, tariffs: [...tariffs.values()], connectorLinks,
    safeguards: {
      providerPublishedNotIndependentlyObserved: true, noAutomaticTeslaStationIdentityMatch: true,
      conditionalOrCompositeTariffsNotFlattened: true, taxesMustBeExplicitForComparableEnergyRate: true,
      noLivePriceClaimWithoutFreshProviderFetch: true, unpublishedLocationsExcluded: true
    }
  };
}