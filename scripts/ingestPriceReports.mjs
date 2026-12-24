/**
 * Adds every open community price report (GitHub issues from the "Supercharger price
 * report" form) to station price history.
 *
 * Reading all open reports on each run, not just the triggering issue, means a report
 * whose own run was cancelled or failed is picked up by the next one.
 *
 * Env: GITHUB_TOKEN, GITHUB_REPOSITORY, ISSUE_NUMBER (optional: also read this issue even
 * if closed, for corrections), PRICE_REPORT_RESULTS (results file for replyPriceReports.mjs),
 * PRICE_REPORTS_FILE (local testing: read issues from a JSON file instead of GitHub).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { dataDir, historyDir, readJson, stationHistoryPath, writeJson } from './lib.mjs';
import { github, githubPages } from './githubIssues.mjs';
import { evaluateReport, isPriceReport, mergeObservation, rejectionMarker } from './priceReports.mjs';

async function loadReports() {
  if (process.env.PRICE_REPORTS_FILE) return JSON.parse(await fs.readFile(process.env.PRICE_REPORTS_FILE, 'utf8')).filter(isPriceReport);
  const issues = await githubPages('/issues?state=open&sort=created&direction=asc');
  const number = Number(process.env.ISSUE_NUMBER || 0);
  if (number && !issues.some(issue => issue.number === number)) issues.push(await github(`/issues/${number}`));
  return issues.filter(isPriceReport);
}

async function alreadyRejected(issue) {
  if (!issue.comments) return false;
  const marker = rejectionMarker(issue.body);
  return (await githubPages(`/issues/${issue.number}/comments`))
    .some(comment => comment.user?.login === 'github-actions[bot]' && comment.body?.includes(marker));
}

const stationsFile = path.join(dataDir, 'stations.json');
const stations = await readJson(stationsFile, []);
if (!stations.length) throw new Error('data/stations.json is missing or empty.');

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
    if (!await alreadyRejected(issue)) results.push({ number: issue.number, status, message, marker: rejectionMarker(issue.body) });
    continue;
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
const rejected = results.length - added;
if (process.env.GITHUB_OUTPUT) await fs.appendFile(process.env.GITHUB_OUTPUT, `added=${added}\nreplies=${results.length}\n`);
console.log(`Price reports: ${added} added, ${rejected} newly rejected.`);
