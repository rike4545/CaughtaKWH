import { readFile, writeFile } from 'node:fs/promises';
import { assessPrice } from '../src/dataQuality.js';

const input = process.argv[2] || 'data/predictions.json';
const output = process.argv[3] || 'data/price-quality-review.json';
const predictions = JSON.parse(await readFile(input, 'utf8'));
if (!Array.isArray(predictions)) throw new Error('Expected an array of predictions');
const generatedAt = new Date().toISOString();
const now = Date.parse(generatedAt);
const records = predictions.map(p => ({
  stationId: p.stationId,
  membershipType: p.membershipType,
  observedAt: p.latestObservedAt ?? null,
  ...assessPrice(p, now)
})).filter(r => r.flags.length);
await writeFile(output, JSON.stringify({ generatedAt, total: predictions.length, flagged: records.length, records }, null, 2) + '\n');
console.log(`Price quality review: ${records.length}/${predictions.length} records flagged; ${output}`);
// Review only: never modifies canonical observations or bypasses validation.
