// Evaluate age at run time, not at prediction-generation time.
export function observationAgeHours(timestamp, now = new Date()) {
  if (!timestamp) return Infinity;
  const time = new Date(timestamp).getTime();
  const current = new Date(now).getTime();
  if (!Number.isFinite(time) || !Number.isFinite(current) || time > current) return Infinity;
  return (current - time) / 3600000;
}

export function needsPriceHistory(predictions, now = new Date(), maxAgeHours = 48) {
  if (!Array.isArray(predictions) || !predictions.length) return true;
  return predictions.some(p => Number(p.sampleCount || 0) < 3 ||
    observationAgeHours(p.latestObservedAt, now) > maxAgeHours);
}
