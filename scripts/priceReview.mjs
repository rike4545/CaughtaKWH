// Automatic review of driver-reported prices. Returns the reasons a price looks doubtful;
// an empty list means it can be published. Doubtful prices are held for the maintainer.
const YEAR_MS = 366 * 86400000;
const MIN_STATE_PRICES = 5;
const MAX_USUAL_CONGESTION = 1.5;

// How far a price may sit from its reference. Listed prices don't say which rate they are, and
// the member rate is normally the lower one, so each rate gets its own allowance.
const ALLOWED = {
  history: { member: [1 / 1.6, 1.6], nonMember: [1 / 1.6, 1.6] },
  listed: { member: [0.4, 1.4], nonMember: [0.6, 1.8] },
  typical: { member: [0.3, 1.5], nonMember: [0.55, 2] },
};
const FIELDS = {
  member: ['memberPricePerKwh', 'memberPeakPricePerKwh'],
  nonMember: ['nonMemberPricePerKwh', 'nonMemberPeakPricePerKwh'],
};
const LABELS = { member: 'Tesla/member', nonMember: 'Non-Tesla' };

const isPrice = value => Number.isFinite(value) && value > 0;
const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  return (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2;
};

export function createPriceReviewer({ stations, listedPrices = {}, now = Date.now() }) {
  const byState = new Map();
  const all = [];
  for (const station of stations) {
    const price = listedPrices[station.id]?.pricePerKwh;
    if (!isPrice(price)) continue;
    all.push(price);
    byState.set(station.state, [...(byState.get(station.state) || []), price]);
  }

  function reference(rate, station, history, observation) {
    // A reporter's own earlier reports can't vouch for a new one, or prices could be walked up step by step.
    const seen = history
      .filter(row => now - Date.parse(row.capturedAt) >= 0 && now - Date.parse(row.capturedAt) < YEAR_MS && (!row.reportedBy || row.reportedBy !== observation.reportedBy)
        && (row.reportIssue == null || row.reportIssue !== observation.reportIssue))
      .flatMap(row => FIELDS[rate].map(field => row[field])).filter(isPrice);
    if (seen.length) return { kind: 'history', low: Math.min(...seen), high: Math.max(...seen), text: 'prices already recorded at this station' };
    const listed = listedPrices[station.id]?.pricePerKwh;
    if (isPrice(listed)) return { kind: 'listed', low: listed, high: listed, text: `the $${listed.toFixed(2)} listed for this station` };
    const inState = byState.get(station.state) || [];
    const pool = inState.length >= MIN_STATE_PRICES ? inState : all;
    if (!pool.length) return null;
    const typical = median(pool);
    return { kind: 'typical', low: typical, high: typical, text: `typical prices in ${pool === inState ? station.state : 'the US'}` };
  }

  return function review(observation, station, history = []) {
    const reasons = [];
    for (const rate of ['member', 'nonMember']) {
      const prices = FIELDS[rate].map(field => observation[field]).filter(isPrice);
      const ref = prices.length ? reference(rate, station, history, observation) : null;
      if (!ref) {
        if (prices.length) reasons.push(`There is nothing to compare the ${LABELS[rate]} price with.`);
        continue;
      }
      const [down, up] = ALLOWED[ref.kind][rate];
      for (const price of prices) {
        if (price < ref.low * down || price > ref.high * up) reasons.push(`${LABELS[rate]} $${price.toFixed(2)}/kWh is far ${price < ref.low * down ? 'below' : 'above'} ${ref.text}.`);
      }
    }
    if (isPrice(observation.memberPricePerKwh) && isPrice(observation.nonMemberPricePerKwh) && observation.nonMemberPricePerKwh < observation.memberPricePerKwh) {
      reasons.push('The Non-Tesla price is lower than the Tesla/member price.');
    }
    if (observation.congestionFeePerMinuteMax > MAX_USUAL_CONGESTION) reasons.push(`The congestion fee of $${observation.congestionFeePerMinuteMax.toFixed(2)}/min is unusually high.`);
    return reasons;
  };
}
