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
