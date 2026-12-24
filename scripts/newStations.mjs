const key = value => String(value ?? '').toLowerCase();

// Discovered stations that are not in the directory yet. Tesla location IDs vary in letter case
// between sources and can change over time, so the supercharge.info ID is checked as well.
export function stationsToAdd(existing, discovered) {
  const ids = new Set(existing.map(station => key(station.id)));
  const superchargeIds = new Set(existing.map(station => station.superchargeInfoId).filter(id => id != null));
  return discovered.filter(station => {
    if (ids.has(key(station.id)) || superchargeIds.has(station.superchargeInfoId)) return false;
    ids.add(key(station.id));
    return true;
  });
}

const teslaId = url => /\/findus\/location\/supercharger\/([^?#/]+)/i.exec(String(url || ''))?.[1] ?? null;

// Existing stations whose Tesla location ID differs from supercharge.info's for the same site.
// Only the link changes: station.id is what price history and saved favorites refer to.
export function teslaUrlFixes(existing, discovered) {
  const bySuperchargeId = new Map(discovered.filter(site => site.superchargeInfoId != null).map(site => [site.superchargeInfoId, site]));
  return existing.flatMap(station => {
    const url = bySuperchargeId.get(station.superchargeInfoId)?.url;
    const current = teslaId(url);
    return current && key(current) !== key(teslaId(station.url)) ? [{ id: station.id, url }] : [];
  });
}
