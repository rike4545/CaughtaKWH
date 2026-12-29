import assert from 'node:assert/strict';
import { createPriceReviewer } from './priceReview.mjs';

const now = Date.parse('2026-12-24T20:00:00Z');
const stations = [...Array(6)].map((_, i) => ({ id: `ny${i}`, state: 'NY' })).concat({ id: 'bare', state: 'NY' }, { id: 'wy', state: 'WY' });
const listedPrices = Object.fromEntries(stations.slice(0, 6).map(s => [s.id, { pricePerKwh: 0.5 }]));
const review = createPriceReviewer({ stations, listedPrices, now });
const station = id => stations.find(s => s.id === id);
const doubts = (id, member, nonMember = null, history = [], extra = {}) =>
  review({ memberPricePerKwh: member, nonMemberPricePerKwh: nonMember, reportedBy: 'driver', ...extra }, station(id), history).length;

// No history: judged by the station's listed price, then the state, then the country.
for (const id of ['ny0', 'bare', 'wy']) {
  assert.equal(doubts(id, 0.35, 0.6), 0, id);
  assert.equal(doubts(id, 0.05), 1, id);
  assert.equal(doubts(id, 1.4), 1, id);
  assert.equal(doubts(id, null, 1.9), 1, id);
}

// History takes over once there is some, but not if it is old or the reporter's own.
const row = (price, extra = {}) => ({ capturedAt: '2026-10-01T00:00:00Z', memberPricePerKwh: price, ...extra });
assert.equal(doubts('ny0', 0.9, null, [row(0.6)]), 0);
assert.equal(doubts('ny0', 0.35, null, [row(0.6)]), 1);
assert.equal(doubts('ny0', 0.9, null, [row(0.6, { reportedBy: 'driver' })]), 1);
assert.equal(doubts('ny0', 0.9, null, [row(0.6, { capturedAt: '2024-01-01T00:00:00Z' })]), 1);

assert.equal(doubts('ny0', 0.5, 0.45), 1, 'non-Tesla below member');
assert.equal(doubts('ny0', 0.4, null, [], { memberPeakPricePerKwh: 2 }), 1, 'peak price');
assert.equal(doubts('ny0', 0.4, null, [], { congestionFeePerMinuteMax: 1 }), 0);
assert.equal(doubts('ny0', 0.4, null, [], { congestionFeePerMinuteMax: 4 }), 1);
assert.equal(createPriceReviewer({ stations, now })({ memberPricePerKwh: 0.4 }, station('ny0')).length, 1, 'nothing to compare with');
console.log('Price review tests passed.');

// Future and non-finite history must not validate a new report.
assert.equal(doubts('ny0', 0.9, null, [row(0.6, { capturedAt: '2027-01-01T00:00:00Z' })]), 1);
assert.equal(doubts('ny0', 0.9, null, [row(Infinity)]), 1);
