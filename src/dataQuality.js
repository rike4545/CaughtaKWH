import { isCurrentPrediction } from './kpis.js';

// Diagnostics only: flags are review signals, not proof of an incorrect price.
export function assessPrice(prediction, now = Date.now()) {
  const price = prediction?.latestObservedPrice;
  const flags = [];
  if (!Number.isFinite(price) || price <= 0) flags.push('Missing or invalid observed price');
  else if (price > 2) flags.push('Unusually high observed price; verify source');
  const observed = Date.parse(prediction?.latestObservedAt || '');
  if (!Number.isFinite(observed)) flags.push('Observation time unavailable');
  else if (observed > now) flags.push('Observation timestamp is in the future');
  else if (!isCurrentPrediction(prediction, now)) flags.push('Historical observation');
  return { flags, fresh: isCurrentPrediction(prediction, now), price: Number.isFinite(price) ? price : null };
}

export function heatmapSlots(prediction) {
  const rows = prediction?.slots || prediction?.hourly || [];
  if (!Array.isArray(rows)) return [];
  return rows.map(row => ({
    slot: Number(row.slot ?? (Number(row.hour) * 2 + (Number(row.minute || 0) >= 30 ? 1 : 0))),
    price: row.expectedPrice,
    samples: row.sampleCount || 0
  })).filter(row => Number.isInteger(row.slot) && row.slot >= 0 && row.slot < 48 && Number.isFinite(row.price) && row.price > 0);
}
