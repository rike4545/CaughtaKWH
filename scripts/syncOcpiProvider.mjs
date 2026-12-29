import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchOcpiProviderSnapshot } from './ocpiProvider.mjs';
import { normalizeOcpiSnapshot } from './ocpiTariffs.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const required = ['OCPI_VERSIONS_URL', 'OCPI_TOKEN', 'OCPI_PROVIDER_COUNTRY_CODE', 'OCPI_PROVIDER_PARTY_ID'];
const missing = required.filter(key => !process.env[key]);
if (missing.length) {
  console.error('Missing authorized OCPI configuration: ' + missing.join(', '));
  console.error('Configure these values only for a provider that has explicitly authorized this integration.');
  process.exit(1);
}
const snapshot = await fetchOcpiProviderSnapshot({
  versionsUrl: process.env.OCPI_VERSIONS_URL,
  token: process.env.OCPI_TOKEN,
  providerCountryCode: process.env.OCPI_PROVIDER_COUNTRY_CODE,
  providerPartyId: process.env.OCPI_PROVIDER_PARTY_ID,
  providerName: process.env.OCPI_PROVIDER_NAME || null
});
const normalized = normalizeOcpiSnapshot(snapshot);
const outputPath = path.resolve(root, process.env.OCPI_OUTPUT || 'data/ocpi-tariffs.json');
if (!outputPath.startsWith(root + path.sep)) throw new Error('OCPI_OUTPUT must remain inside the repository.');
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
const temporaryPath = outputPath + '.tmp';
fs.writeFileSync(temporaryPath, JSON.stringify(normalized, null, 2) + '\n');
fs.renameSync(temporaryPath, outputPath);
console.log('Fetched and normalized ' + normalized.tariffCount + ' OCPI tariffs and ' + normalized.connectorLinkCount + ' connector links for ' + normalized.provider.countryCode + '-' + normalized.provider.partyId + '.');
