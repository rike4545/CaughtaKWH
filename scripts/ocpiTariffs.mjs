const ISO_CURRENCY = /^[A-Z]{3}$/;
const PRICE_COMPONENT_TYPES = new Set(['ENERGY', 'FLAT', 'PARKING_TIME', 'TIME']);

function asDate(value, field) {
  if (value == null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) || Number.isNaN(Date.parse(value))) throw new Error('Invalid OCPI ' + field + ': expected an ISO-8601 date-time.');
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
  if (!element || typeof element !== 'object' || !Array.isArray(element.price_components) || element.price_components.length === 0) throw new Error('OCPI tariff element ' + index + ' must contain price_components.');
  const restrictions = Array.isArray(element.restrictions) ? element.restrictions.map(r => {
    if (!r || typeof r !== 'object' || Array.isArray(r)) throw new Error('Invalid OCPI tariff restriction.');
    return structuredClone(r);
  }) : [];
  const priceComponents = element.price_components.map((component, componentIndex) => {
    if (!component || !PRICE_COMPONENT_TYPES.has(component.type)) throw new Error('Unsupported OCPI price component type at element ' + index + ', component ' + componentIndex + '.');
    const price = finiteNonNegative(component.price, 'price component price');
    if (!Number.isInteger(component.step_size) || component.step_size <= 0) throw new Error('Invalid OCPI step_size: expected a positive integer.');
    if (component.tax != null && (typeof component.tax !== 'number' || !Number.isFinite(component.tax) || component.tax < 0 || component.tax > 100)) throw new Error('Invalid OCPI price component tax percentage.');
    return { type: component.type, price, stepSize: component.step_size, ...(component.tax == null ? {} : { taxPercent: component.tax }) };
  });
  return { restrictions, priceComponents };
}

export function normalizeOcpiSnapshot(snapshot, { importedAt = new Date().toISOString() } = {}) {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) throw new Error('OCPI snapshot must be an object.');
  if (snapshot.ocpiVersion !== '2.3.0') throw new Error('Only OCPI 2.3.0 snapshots are currently supported.');
  const provider = snapshot.provider;
  if (!provider || typeof provider !== 'object' || !/^[A-Z]{2}$/.test(provider.countryCode ?? '') || !/^[A-Z0-9]{3}$/.test(provider.partyId ?? '')) throw new Error('OCPI snapshot requires provider.countryCode and provider.partyId.');
  if (!Array.isArray(snapshot.tariffs) || !Array.isArray(snapshot.locations)) throw new Error('OCPI snapshot requires tariffs and locations arrays.');
  if (!snapshot.fetchedAt) throw new Error('OCPI snapshot requires fetchedAt so source freshness can be assessed.');
  const tariffs = new Map();
  for (const tariff of snapshot.tariffs) {
    if (!tariff || typeof tariff.id !== 'string' || !tariff.id.trim()) throw new Error('Every OCPI tariff requires a non-empty id.');
    if (tariffs.has(tariff.id)) throw new Error('Duplicate OCPI tariff id: ' + tariff.id);
    if (!Array.isArray(tariff.elements) || tariff.elements.length === 0) throw new Error('OCPI tariff ' + tariff.id + ' has no elements.');
    if (typeof tariff.currency !== 'string' || !ISO_CURRENCY.test(tariff.currency)) throw new Error('Invalid OCPI tariff currency.');
    if (!tariff.last_updated) throw new Error('OCPI tariff ' + tariff.id + ' requires last_updated.');
    if (tariff.tax_included != null && typeof tariff.tax_included !== 'boolean') throw new Error('OCPI tariff ' + tariff.id + ' has invalid tax_included.');
    const startDateTime = asDate(tariff.start_date_time, 'start_date_time');
    const endDateTime = asDate(tariff.end_date_time, 'end_date_time');
    if (startDateTime && endDateTime && Date.parse(endDateTime) <= Date.parse(startDateTime)) throw new Error('OCPI tariff ' + tariff.id + ' has an invalid effective date range.');
    const elements = tariff.elements.map(normalizeElement);
    const simpleEnergyRate = elements.length === 1 && elements[0].restrictions.length === 0 && elements[0].priceComponents.length === 1 && elements[0].priceComponents[0].type === 'ENERGY' ? elements[0].priceComponents[0].price : null;
    const hasSessionPriceBounds = tariff.min_price != null || tariff.max_price != null;
    tariffs.set(tariff.id, {
      id: tariff.id, currency: tariff.currency, type: tariff.type ?? null, taxIncluded: tariff.tax_included ?? null,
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
  const connectorLinks = [];
  for (const location of snapshot.locations) {
    if (!location || typeof location.id !== 'string' || !Array.isArray(location.evses)) continue;
    for (const evse of location.evses) {
      if (!evse || typeof evse.uid !== 'string' || !Array.isArray(evse.connectors)) continue;
      for (const connector of evse.connectors) {
        if (!connector || typeof connector.id !== 'string') continue;
        const tariffIds = Array.isArray(connector.tariff_ids) ? [...new Set(connector.tariff_ids.filter(id => typeof id === 'string'))] : [];
        for (const tariffId of tariffIds) connectorLinks.push({ locationId: location.id, evseUid: evse.uid, connectorId: connector.id, tariffId, tariffKnown: tariffs.has(tariffId) });
      }
    }
  }
  return {
    schemaVersion: 1, standard: 'OCPI', ocpiVersion: snapshot.ocpiVersion ?? '2.3.0',
    provider: { countryCode: provider.countryCode, partyId: provider.partyId, name: provider.name ?? null },
    importedAt: new Date(importedAt).toISOString(), sourceFetchedAt: asDate(snapshot.fetchedAt, 'fetchedAt'),
    sourceEndpoint: safeSourceEndpoint(snapshot.sourceEndpoint),
    tariffCount: tariffs.size, connectorLinkCount: connectorLinks.length,
    tariffs: [...tariffs.values()], connectorLinks,
    safeguards: {
      providerPublishedNotIndependentlyObserved: true, noAutomaticTeslaStationIdentityMatch: true,
      conditionalOrCompositeTariffsNotFlattened: true, taxesMustBeExplicitForComparableEnergyRate: true,
      noLivePriceClaimWithoutFreshProviderFetch: true
    }
  };
}
