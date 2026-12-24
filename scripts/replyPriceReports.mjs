// Replies to the reports handled by ingestPriceReports.mjs. Runs only after the data is pushed.
import fs from 'node:fs/promises';
import path from 'node:path';
import { dataDir, readJson } from './lib.mjs';
import { github } from './githubIssues.mjs';

const results = JSON.parse(await fs.readFile(process.env.PRICE_REPORT_RESULTS, 'utf8'));
const { leaderboard = [] } = await readJson(path.join(dataDir, 'contributors.json'), {});

for (const { number, status, message, marker, author, closed } of results) {
  if (status !== 'success') {
    await github(`/issues/${number}/comments`, { method: 'POST', body: { body: `${status === 'held' ? '🔎' : '⚠️'} ${message}\n\n${marker}` } });
    continue;
  }
  const me = leaderboard.find(row => row.login === author);
  const total = me ? `\n\nThat's **${me.reports}** report${me.reports === 1 ? '' : 's'} across **${me.stations}** station${me.stations === 1 ? '' : 's'}. See all contributors in CONTRIBUTORS.md.` : '';
  await github(`/issues/${number}/comments`, { method: 'POST', body: { body: `✅ ${message}${total}` } });
  if (!closed) await github(`/issues/${number}`, { method: 'PATCH', body: { state: 'closed', state_reason: 'completed' } });
}
console.log(`Replied to ${results.length} report(s).`);
