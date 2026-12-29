import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeOcpiSnapshot } from './ocpiTariffs.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const inputPath = path.resolve(root, process.env.OCPI_INPUT ?? 'data/ocpi/provider-snapshot.json');
const outputPath = path.resolve(root, process.env.OCPI_OUTPUT ?? 'data/ocpi-tariffs.json');
if (!fs.existsSync(inputPath)) {
  console.error('OCPI snapshot not found: ' + path.relative(root, inputPath));
  console.error('Provide a provider-authorized OCPI export through OCPI_INPUT. No public endpoint is assumed.');
  process.exit(1);
}
const normalized = normalizeOcpiSnapshot(JSON.parse(fs.readFileSync(inputPath, 'utf8')));
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
const temporaryPath = outputPath + '.tmp';
fs.writeFileSync(temporaryPath, JSON.stringify(normalized, null, 2) + '\n');
fs.renameSync(temporaryPath, outputPath);
console.log('Imported ' + normalized.tariffCount + ' OCPI tariffs and ' + normalized.connectorLinkCount + ' connector links from ' + normalized.provider.countryCode + '-' + normalized.provider.partyId + '.');
