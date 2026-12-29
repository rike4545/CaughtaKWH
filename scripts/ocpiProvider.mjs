import { randomUUID } from 'node:crypto';

const OCPI_SUCCESS = 1000;
const PAGE_SIZE = 100;
const MAX_PAGES = 500;
const MAX_RECORDS = 50000;
const MAX_RESPONSE_BYTES = 12 * 1024 * 1024;

function httpsUrl(value, label) {
  let url;
  try { url = new URL(value); } catch { throw new Error(label + ' must be a valid HTTPS URL.'); }
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error(label + ' must use HTTPS and must not embed credentials.');
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const octets = host.split('.').map(Number);
  const isIpv4 = octets.length === 4 && octets.every(value => Number.isInteger(value) && value >= 0 && value <= 255);
  const privateIpv4 = isIpv4 && (
    octets[0] === 0 || octets[0] === 10 || octets[0] === 127
    || (octets[0] === 100 && octets[1] >= 64 && octets[1] <= 127)
    || (octets[0] === 169 && octets[1] === 254)
    || (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31)
    || (octets[0] === 192 && octets[1] === 168)
  );
  const privateIpv6 = host.includes(':') && (host === '::' || host === '::1' || host.startsWith('fc') || host.startsWith('fd')
    || host.startsWith('fe80:') || host.startsWith('ff') || host.startsWith('::ffff:127.')
    || host.startsWith('::ffff:10.') || host.startsWith('::ffff:192.168.'));
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')
    || host.endsWith('.internal') || host.endsWith('.intranet') || host.endsWith('.home.arpa')
    || privateIpv4 || privateIpv6) {
    throw new Error(label + ' must not target a local or private host.');
  }
  return url;
}

function readEnvelope(payload, label) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || payload.status_code !== OCPI_SUCCESS) {
    const code = Number.isInteger(payload?.status_code) ? payload.status_code : 'missing';
    throw new Error(label + ' returned an unsuccessful OCPI response (status ' + code + ').');
  }
  return payload.data;
}

function nextLink(header) {
  if (!header) return null;
  for (const part of header.split(',')) {
    const match = part.match(/<([^>]+)>\s*;\s*rel\s*=\s*"?next"?/i);
    if (match) return match[1];
  }
  return null;
}

export function ocpiAuthorization(token) {
  if (typeof token !== 'string' || !token.trim()) throw new Error('An OCPI credentials token is required.');
  return 'Token ' + Buffer.from(token + '\n', 'utf8').toString('base64');
}

async function requestJson(url, { token, fetchImpl, correlationId, timeoutMs }) {
  const response = await fetchImpl(url, {
    method: 'GET',
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      Accept: 'application/json',
      Authorization: ocpiAuthorization(token),
      'X-Request-ID': randomUUID(),
      'X-Correlation-ID': correlationId
    }
  });
  if (!response.ok) throw new Error('OCPI request failed with HTTP ' + response.status + ' for ' + new URL(url).pathname + '.');
  const text = await response.text();
  if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) throw new Error('OCPI response exceeded the 12 MiB safety limit.');
  let payload;
  try { payload = JSON.parse(text); } catch { throw new Error('OCPI endpoint returned invalid JSON for ' + new URL(url).pathname + '.'); }
  return { data: readEnvelope(payload, new URL(url).pathname), headers: response.headers };
}

async function getPagedModule(endpoint, options) {
  const base = httpsUrl(endpoint, 'OCPI module endpoint');
  const first = new URL(base);
  first.searchParams.set('offset', '0');
  first.searchParams.set('limit', String(PAGE_SIZE));
  let current = first;
  const visited = new Set();
  const records = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    if (visited.has(current.href)) throw new Error('OCPI pagination loop detected for ' + base.pathname + '.');
    visited.add(current.href);
    const response = await requestJson(current.href, options);
    if (!Array.isArray(response.data)) throw new Error('OCPI module ' + base.pathname + ' must return a data array.');
    records.push(...response.data);
    if (records.length > MAX_RECORDS) throw new Error('OCPI module exceeded the 50,000-record safety limit.');
    const link = nextLink(response.headers.get('link'));
    if (link) {
      const next = httpsUrl(new URL(link, current).href, 'OCPI pagination link');
      if (next.origin !== base.origin) throw new Error('OCPI pagination link changed origin; refusing to forward credentials.');
      current = next;
      continue;
    }
    const total = Number(response.headers.get('x-total-count'));
    const limit = Number(response.headers.get('x-limit')) || PAGE_SIZE;
    if (Number.isFinite(total) && total > records.length && response.data.length > 0) {
      const next = new URL(current);
      next.searchParams.set('offset', String(Number(next.searchParams.get('offset') || 0) + response.data.length));
      next.searchParams.set('limit', String(Math.min(limit, PAGE_SIZE)));
      current = next;
      continue;
    }
    return records;
  }
  throw new Error('OCPI pagination exceeded the 500-page safety limit for ' + base.pathname + '.');
}

export async function fetchOcpiProviderSnapshot({
  versionsUrl, token, providerCountryCode, providerPartyId, providerName = null,
  fetchImpl = globalThis.fetch, timeoutMs = 20000, fetchedAt = new Date().toISOString()
} = {}) {
  const versionsEndpoint = httpsUrl(versionsUrl, 'OCPI versions URL');
  if (typeof fetchImpl !== 'function') throw new Error('A Fetch-compatible HTTP client is required.');
  if (!/^[A-Z]{2}$/.test(providerCountryCode ?? '') || !/^[A-Z0-9]{3}$/.test(providerPartyId ?? '')) {
    throw new Error('Set OCPI_PROVIDER_COUNTRY_CODE and OCPI_PROVIDER_PARTY_ID to the provider CPO identity.');
  }
  const correlationId = randomUUID();
  const requestOptions = { token, fetchImpl, correlationId, timeoutMs };
  const versionsResponse = await requestJson(versionsEndpoint.href, requestOptions);
  if (!Array.isArray(versionsResponse.data)) throw new Error('OCPI versions endpoint must return a data array.');
  const selectedVersion = versionsResponse.data.find(item => item?.version === '2.3.0');
  if (!selectedVersion?.url) throw new Error('Provider does not advertise OCPI 2.3.0; no fallback version is enabled.');
  const versionDetailsUrl = httpsUrl(selectedVersion.url, 'OCPI version details URL');
  const detailsResponse = await requestJson(versionDetailsUrl.href, requestOptions);
  const details = detailsResponse.data;
  if (!details || details.version !== '2.3.0' || !Array.isArray(details.endpoints)) throw new Error('OCPI 2.3.0 version details are invalid.');
  const moduleUrl = identifier => {
    const endpoint = details.endpoints.find(item => item?.identifier === identifier && item?.role === 'SENDER');
    if (!endpoint?.url) throw new Error('Provider does not expose a sender endpoint for OCPI ' + identifier + '.');
    return httpsUrl(endpoint.url, 'OCPI ' + identifier + ' endpoint').href;
  };
  const [locations, tariffs] = await Promise.all([
    getPagedModule(moduleUrl('locations'), requestOptions),
    getPagedModule(moduleUrl('tariffs'), requestOptions)
  ]);
  return {
    ocpiVersion: '2.3.0',
    provider: { countryCode: providerCountryCode, partyId: providerPartyId, name: providerName },
    fetchedAt: new Date(fetchedAt).toISOString(),
    sourceEndpoint: versionDetailsUrl.origin + versionDetailsUrl.pathname,
    locations, tariffs
  };
}
