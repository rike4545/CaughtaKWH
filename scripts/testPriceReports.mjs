import assert from 'node:assert/strict';
import { evaluateReport, formReportIssue, isPriceReport, mergeObservation, replyMarker, reviewState } from './priceReports.mjs';

const now = Date.parse('2026-12-24T20:00:00Z');
const stations = [
  { id: 'LakeGroveNYsupercharger', name: 'Lake Grove, NY', state: 'NY', stalls: 8, url: 'https://www.tesla.com/findus/location/supercharger/LakeGroveNYsupercharger' },
  { id: '11286', name: 'Norman, OK', state: 'OK', url: 'https://www.tesla.com/findus/location/supercharger/492864' },
];
const report = (fields = {}, extra = {}) => ({
  number: 7,
  created_at: '2026-12-24T18:40:00Z',
  user: { login: 'driver' },
  body: Object.entries({
    Station: 'LakeGroveNYsupercharger',
    'Tesla / member price ($/kWh)': '0.43',
    'Tesla / member PEAK price ($/kWh)': null,
    'Non-Tesla price ($/kWh)': null,
    'Non-Tesla PEAK price ($/kWh)': null,
    'Congestion fee ($/min)': null,
    'When did you see this? (YYYY-MM-DD)': null,
    Notes: null,
    ...fields,
  }).map(([label, value]) => `### ${label}\n\n${value ?? '_No response_'}`).join('\n\n'),
  ...extra,
});

// Found by the form's content: the label and title don't matter, and other issues are ignored.
assert.equal(isPriceReport(report()), true);
assert.equal(isPriceReport({ body: 'Weekly improvement backlog' }), false);
assert.equal(isPriceReport({ ...report(), pull_request: {} }), false);

const full = evaluateReport(report({
  'Tesla / member price ($/kWh)': '$0.30', 'Tesla / member PEAK price ($/kWh)': '0.43',
  'Non-Tesla price ($/kWh)': '0.65', 'Non-Tesla PEAK price ($/kWh)': '0.78', 'Congestion fee ($/min)': '0.50',
}), stations, now);
assert.equal(full.status, 'success');
assert.deepEqual(
  ['memberPricePerKwh', 'memberPeakPricePerKwh', 'nonMemberPricePerKwh', 'nonMemberPeakPricePerKwh', 'congestionFeePerMinuteMax', 'lowestObservedPricePerKwh'].map(key => full.observation[key]),
  [0.3, 0.43, 0.65, 0.78, 0.5, 0.3],
);

// Stations resolve by ID or by Tesla link, including one whose Tesla ID differs from ours.
assert.equal(evaluateReport(report({ Station: 'https://www.tesla.com/findus/location/supercharger/492864?x=1' }), stations, now).station.id, '11286');

// Same-day and undated reports keep the submission time; older ones keep their own date.
const seen = date => evaluateReport(report({ 'When did you see this? (YYYY-MM-DD)': date }), stations, now);
assert.equal(seen(null).observation.capturedAt, '2026-12-24T18:40:00.000Z');
assert.equal(seen('2026-12-24').observation.capturedAt, '2026-12-24T18:40:00.000Z');
assert.equal(seen('2026-12-20').observation.capturedAt, '2026-12-20T00:00:00.000Z');
for (const bad of ['2027-02-01', '2025-01-01', 'yesterday']) assert.equal(seen(bad).status, 'error', bad);

for (const fields of [
  { Station: 'Nowhere' },
  { Station: null },
  { 'Tesla / member price ($/kWh)': null },
  { 'Tesla / member price ($/kWh)': '43' },
  { 'Tesla / member price ($/kWh)': 'cheap' },
  { 'Tesla / member PEAK price ($/kWh)': '0.20' },
]) assert.equal(evaluateReport(report(fields), stations, now).status, 'error', JSON.stringify(fields));

// Reporter text can't break out of the quoted reply.
const hostile = evaluateReport(report({ Station: '`@someone`\n$(id) <!-- x -->' }), stations, now).message;
assert.match(hostile, /matching `@someone \$\(id\) <!-- x -->`\. Use/);

// An edited report replaces its earlier reading and leaves others alone.
const first = evaluateReport(report(), stations, now).observation;
const edited = evaluateReport(report({ 'Tesla / member price ($/kWh)': '0.45' }), stations, now).observation;
const merged = mergeObservation(mergeObservation([{ capturedAt: '2026-06-16T00:00:00Z', memberPricePerKwh: 0.43 }], first), edited);
assert.deepEqual(merged.map(row => row.memberPricePerKwh), [0.43, 0.45]);

// Only the owner's /approve, after the bot's reply to this exact text, releases a held report.
const bot = { user: { login: 'github-actions[bot]' }, body: `held ${replyMarker('a')}` };
const say = (login, body = '/approve') => ({ user: { login }, body });
const approved = (body, comments) => reviewState(body, comments, 'owner').approved;
assert.equal(approved('a', [bot, say('Owner')]), true);
assert.equal(approved('a', [bot, say('driver')]), false);
assert.equal(approved('a', [bot, say('owner', 'do not /approve')]), false);
assert.equal(approved('a', [say('owner'), bot]), false);
assert.equal(approved('edited', [bot, say('owner')]), false);
assert.equal(reviewState('a', [say('driver', replyMarker('a'))], 'owner').replied, false);

// A Google Form price survives the round trip through an issue.
const filed = { ...formReportIssue({ ...first, congestionFeePerMinuteMax: 0.5, capturedAt: '2026-12-22T10:00:00.000Z' }, 'row'), number: 9, created_at: '2026-12-24T18:40:00Z', user: { login: 'github-actions[bot]' } };
assert.equal(isPriceReport(filed), true);
const back = evaluateReport(filed, stations, now).observation;
assert.deepEqual([back.memberPricePerKwh, back.nonMemberPricePerKwh, back.congestionFeePerMinuteMax, back.capturedAt, back.source, back.reportedBy],
  [0.43, null, 0.5, '2026-12-22T10:00:00.000Z', 'community_form', 'anonymous (Google Form)']);

console.log('Price report tests passed.');

// Malformed input must not be silently converted into a valid positive price.
for (const value of ['-0.43', '0.43abc', '0.4.3', '4e-1', '$-0.43']) {
  assert.equal(evaluateReport(report({ 'Tesla / member price ($/kWh)': value }), stations, now).status, 'error', value);
}
assert.equal(evaluateReport(report({ 'Tesla / member price ($/kWh)': '.43' }), stations, now).status, 'success');
