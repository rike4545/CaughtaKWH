/**
 * Adds every open community price report (GitHub issues from the "Supercharger price
 * report" form) to station price history.
 *
 * Reading all open reports on each run, not just the triggering issue, means a report
 * whose own run was cancelled or failed is picked up by the next one.
 *
 * Each price is reviewed automatically (priceReview.mjs). A doubtful one is held, not published,
 * until the repository owner comments /approve on the issue.
 *
 * Env: GITHUB_TOKEN, GITHUB_REPOSITORY, ISSUE_NUMBER (optional: also read this issue even
 * if closed, for corrections), PRICE_REPORT_RESULTS (results file for replyPriceReports.mjs),
 * PRICE_REPORTS_FILE (local testing: read issues from a JSON file instead of GitHub).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { dataDir, historyDir, readJson, stationHistoryPath, writeJson } from './lib.mjs';
import { github, githubPages } from './githubIssues.mjs';
import { evaluateReport, isPriceReport, mergeObservation, replyMarker, reviewState } from './priceReports.mjs';
import { createPriceReviewer } from './priceReview.mjs';

async function loadReports() {
  if (process.env.PRICE_REPORTS_FILE) return JSON.parse(await fs.readFile(process.env.PRICE_REPORTS_FILE, 'utf8')).filter(isPriceReport);
  const issues = await githubPages('/issues?state=open&sort=created&direction=asc');
  const number = Number(process.env.ISSUE_NUMBER || 0);
  if (number && !issues.some(issue => issue.number === number)) issues.push(await github(`/issues/${number}`));
  return issues.filter(isPriceReport);
}

async function readReviewState(issue) {
  const comments = issue.comments ? await githubPages(`/issues/${issue.number}/comments`) : [];
  return reviewState(issue.body, comments, process.env.GITHUB_REPOSITORY?.split('/')[0]);
}

const stationsFile = path.join(dataDir, 'stations.json');
const stations = await readJson(stationsFile, []);
if (!stations.length) throw new Error('data/stations.json is missing or empty.');

const { prices: listedPrices = {} } = await readJson(path.join(dataDir, 'listed-prices.json'), {});
const review = createPriceReviewer({ stations, listedPrices });

const histories = new Map();
for (const file of (await fs.readdir(historyDir)).filter(name => name.endsWith('.json'))) {
  const rows = await readJson(path.join(historyDir, file), null);
  if (Array.isArray(rows)) histories.set(path.basename(file, '.json'), rows);
}

const results = [];
const changed = new Set();
for (const issue of await loadReports()) {
  const { status, station, observation, message } = evaluateReport(issue, stations);
  if (status === 'error') {
    if (!(await readReviewState(issue)).replied) results.push({ number: issue.number, status, message, marker: replyMarker(issue.body) });
    continue;
  }
  const doubts = review(observation, station, histories.get(station.id));
  if (doubts.length) {
    const { replied, approved } = await readReviewState(issue);
    if (!approved) {
      if (!replied) results.push({ number: issue.number, status: 'held', marker: replyMarker(issue.body), message: `Thanks! This price looks unusual, so it is held for a maintainer to check:\n- ${doubts.join('\n- ')}\n\nIf it was a typo, edit this issue and it will be checked again. Maintainer: comment \`/approve\` to publish it, or close the issue to decline.` });
      continue;
    }
  }
  // A corrected report may name a different station, so take the old reading off the first one.
  for (const [id, rows] of histories) {
    if (id !== station.id && rows.some(row => row.reportIssue === issue.number)) {
      histories.set(id, rows.filter(row => row.reportIssue !== issue.number));
      changed.add(id);
    }
  }
  histories.set(station.id, mergeObservation(histories.get(station.id) || [], observation));
  changed.add(station.id);
  station.lastObservationSource = 'community_report';
  results.push({ number: issue.number, status, message, author: observation.reportedBy, closed: issue.state === 'closed' });
}

for (const id of changed) await writeJson(stationHistoryPath(id), histories.get(id));
if (changed.size) await writeJson(stationsFile, stations);
if (process.env.PRICE_REPORT_RESULTS) await fs.writeFile(process.env.PRICE_REPORT_RESULTS, JSON.stringify(results));

const added = results.filter(result => result.status === 'success').length;
const held = results.filter(result => result.status === 'held').length;
if (process.env.GITHUB_OUTPUT) await fs.appendFile(process.env.GITHUB_OUTPUT, `added=${added}\nreplies=${results.length}\n`);
console.log(`Price reports: ${added} added, ${held} newly held for review, ${results.length - added - held} newly rejected.`);
