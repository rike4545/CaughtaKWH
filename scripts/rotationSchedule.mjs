// Prints the four six-hour state batches used by the scheduled scraper.
// The shared stateRotation helper is the source of truth.
//
// Usage: node scripts/rotationSchedule.mjs [days] [rotationCount]
//   days           how many days to list (default 7)
//   rotationCount  override states per six-hour run (default: read from price-refresh.yml, else 8)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const stations = JSON.parse(fs.readFileSync(path.join(root, 'data', 'stations.json'), 'utf8'));

// Read the live SCRAPE_ROTATION_COUNT from the workflow so this stays honest if it changes.
function rotationCountFromWorkflow() {
  try {
    const yml = fs.readFileSync(path.join(root, '.github', 'workflows', 'price-refresh.yml'), 'utf8');
    const match = yml.match(/^\s*SCRAPE_ROTATION_COUNT:\s*(\d+)/m);
    return match ? Number(match[1]) : null;
  } catch { return null; }
}

const days = Math.max(1, Number(process.argv[2]) || 7);
const rotationCount = Math.max(1, Number(process.argv[3]) || rotationCountFromWorkflow() || 8);

import { rotatedStateWindow } from './stateRotation.mjs';

const states = [...new Set(stations.map(s => s.state).filter(Boolean).map(String))];
const N = states.length;
const now = new Date();
console.log(`Scrape rotation — ${rotationCount} states per six-hour run over ${N} regions (${days}-day view)`);
console.log(`Four runs/day advance by one full batch; a complete sweep takes about ${Math.ceil(N / rotationCount)} runs.\\n`);
for (let i = 0; i < days; i++) {
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + i));
  const dow = date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
  for (const hour of [0, 6, 12, 18]) {
    const runAt = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), hour, 37));
    const marker = i === 0 && hour === Math.floor(now.getUTCHours() / 6) * 6 ? '  <- current slot' : '';
    console.log(`  ${runAt.toISOString().slice(0, 16)}Z (${dow}): ${rotatedStateWindow(states, runAt, { rotationCount }).join(', ')}${marker}`);
  }
}
