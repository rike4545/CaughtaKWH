import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSourceHealth } from './sourceHealth.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = file => {
  try { return JSON.parse(fs.readFileSync(path.join(root, 'data', file), 'utf8')); }
  catch { return {}; }
};
const health = buildSourceHealth({
  scrape: read('scrape-health.json'),
  listedPrices: read('listed-prices.json'),
  ocpi: read('ocpi-tariffs.json')
});
const output = path.join(root, 'data', 'source-health.json');
const temporary = output + '.tmp';
fs.writeFileSync(temporary, JSON.stringify(health, null, 2) + '\n');
fs.renameSync(temporary, output);
console.log('Source health written: Tesla=' + health.summary.status + '; AFDC listed references=' + health.sources.afdcListedPrices.listedStationCount + '; OCPI tariffs=' + health.sources.ocpiPublishedTariffs.tariffCount + '.');
