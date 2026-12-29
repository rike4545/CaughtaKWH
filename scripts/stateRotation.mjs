// Deterministic, non-overlapping state batches for each scheduled collection run.
// The price-refresh workflow runs every six hours. Advancing by the batch width on
// each run avoids scraping the same eight-state window four times in one UTC day.
export function dayOfYearUTC(date) {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const today = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.floor((today - start) / 86400000);
}

export function rotationRunIndex(date, runsPerDay = 4) {
  const runs = Math.max(1, Math.floor(Number(runsPerDay) || 4));
  const slot = Math.min(runs - 1, Math.floor(date.getUTCHours() / (24 / runs)));
  return (dayOfYearUTC(date) - 1) * runs + slot;
}

export function rotatedStateWindow(states, date, { rotationCount = 8, runsPerDay = 4 } = {}) {
  const list = [...new Set((states || []).filter(Boolean).map(String))].sort((a, b) => a.localeCompare(b));
  if (!list.length) return [];
  const width = Math.min(list.length, Math.max(1, Math.floor(Number(rotationCount) || 1)));
  const start = (rotationRunIndex(date, runsPerDay) * width) % list.length;
  return Array.from({ length: width }, (_, offset) => list[(start + offset) % list.length]);
}
