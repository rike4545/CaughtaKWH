const LOW_PRICE_THRESHOLD = Number(process.env.LOW_PRICE_THRESHOLD || 0.30);
const TESLA_LOCATION_BASE = 'https://www.tesla.com/findus/location/supercharger';

export function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function halfHourSlot(date) {
  return date.getHours() * 2 + (date.getMinutes() >= 30 ? 1 : 0);
}

export function hoursSince(iso) {
  return iso ? Math.max(0, (Date.now() - new Date(iso).getTime()) / 36e5) : Infinity;
}

function compact(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '');
}

function readableSlug(value) {
  return String(value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\[.*?\]/g, '')
    .replace(/supercharger/ig, '')
    .replace(/&/g, 'and')
    .replace(/[^a-zA-Z0-9]+/g, '')
    .trim();
}

function locationIdFromUrl(value) {
  return String(value || '').match(/\/findus\/location\/supercharger\/([^?#/]+)/i)?.[1] || null;
}

function plausibleLocationId(value) {
  const id = String(value || '').trim();
  if (/^\d{3,}$/.test(id)) return true;
  return /[a-z]/i.test(id) && /supercharger/i.test(id);
}

function locationUrl(id) {
  return `${TESLA_LOCATION_BASE}/${encodeURIComponent(String(id))}`;
}

export function stationCandidates(station) {
  const candidates = [];
  const push = (url, reason) => {
    if (!url || !String(url).includes('/findus/location/supercharger/')) return;
    const id = locationIdFromUrl(url);
    if (!plausibleLocationId(id)) return;
    candidates.push({ url: String(url).split('?')[0], reason });
  };
  const pushId = (id, reason) => {
    if (plausibleLocationId(id)) push(locationUrl(id), reason);
  };

  push(station.url, 'stored_tesla_url');
  pushId(station.teslaLocationId || station.locationId, 'explicit_location_id');
  pushId(station.id, 'station_id');

  const city = readableSlug(station.city || '').replace(/^The/i, '');
  const state = compact(station.state || '');
  const name = readableSlug(station.name || '');
  const cityState = city && state ? `${city}${state}supercharger` : '';
  const nameState = name && state ? `${name}${state}supercharger` : '';
  const nameOnly = name ? `${name}supercharger` : '';

  pushId(cityState, 'city_state_slug');
  pushId(nameState, 'name_state_slug');
  pushId(nameOnly, 'name_slug');

  const seen = new Set();
  return candidates
    .filter(candidate => {
      const key = candidate.url.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, Number(process.env.MAX_SITE_CANDIDATES || 6));
}

function decodeEntities(value) {
  return String(value || '')
    .replace(/\\u002F/gi, '/')
    .replace(/\\u0026/gi, '&')
    .replace(/&amp;/gi, '&')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#x2F;/gi, '/')
    .replace(/&#47;/g, '/')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

export function normalizeText(text) {
  return decodeEntities(text)
    .replace(/\u00a0/g, ' ')
    .replace(/<\s*br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|section|article|span|li|dt|dd|tr|td|th|h\d)>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\\n|\\r|\\t/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseDollarValue(value) {
  // Keep sub-cent precision from source pages. Some station schedules publish rates
  // to three decimal places; rounding to cents can collapse distinct peak/off-peak rates
  // and can move a value across a low-price threshold.
  const raw = String(value).replace(/[^0-9.]/g, '');
  if (!/^\d+(?:\.\d{1,3})?$/.test(raw)) return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 2.5) return null;
  return Number(parsed.toFixed(3));
}

function lowPriceId(price) {
  return typeof price === 'number' && price < LOW_PRICE_THRESHOLD ? 'low_under_030_kwh' : null;
}

function extractPriceCandidates(text) {
  const normalized = normalizeText(text);
  const candidates = [];
  const patterns = [
    /(?:\$\s*([0-9]+(?:\.[0-9]{1,3})?)\s*(?:\/|per)?\s*(?:kwh|kw\s*h|kilowatt[-\s]?hour))/ig,
    /(?:([0-9]+(?:\.[0-9]{1,3})?)\s*(?:usd|dollars?)?\s*(?:\/|per)\s*(?:kwh|kw\s*h|kilowatt[-\s]?hour))/ig,
    /(?:(?:kwh|kw\s*h|kilowatt[-\s]?hour)[^$0-9]{0,60}\$\s*([0-9]+(?:\.[0-9]{1,3})?))/ig,
    /(?:price|pricing|rate|cost|charging)[^$0-9]{0,80}\$\s*([0-9]+(?:\.[0-9]{1,3})?)/ig
  ];
  for (const pattern of patterns) {
    for (const match of normalized.matchAll(pattern)) {
      const price = parseDollarValue(match[1]);
      if (price === null) continue;
      const index = match.index ?? 0;
      const evidence = normalized.slice(Math.max(0, index - 180), Math.min(normalized.length, index + 300));
      candidates.push({ price, index, evidence, lowPriceId: lowPriceId(price) });
    }
  }
  const deduped = [];
  const seen = new Set();
  for (const candidate of candidates) {
    const key = `${candidate.price}-${Math.floor(candidate.index / 80)}`;
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(candidate);
    }
  }
  return deduped;
}

function scoreCandidate(candidate, role) {
  const evidence = candidate.evidence.toLowerCase();
  let score = 0;
  if (/pricing|price|rate|cost|charging/.test(evidence)) score += 20;
  if (/kwh|kw h|kilowatt/.test(evidence)) score += 25;
  if (/supercharg/.test(evidence)) score += 8;
  if (/member|tesla/.test(evidence)) score += role === 'member' ? 22 : 4;
  if (/non[-\s]?tesla|non[-\s]?member|other ev|third[-\s]?party|nacs partner/.test(evidence)) score += role === 'nonMember' ? 25 : -12;
  if (/idle|parking|minute|min|congestion/.test(evidence)) score -= role === 'congestion' ? -15 : 30;
  if (candidate.price < 0.08) score -= 20;
  if (candidate.price > 1.25) score -= 15;
  return score;
}

function bestCandidate(candidates, role) {
  if (!candidates.length) return null;
  return [...candidates].sort((a, b) => scoreCandidate(b, role) - scoreCandidate(a, role))[0];
}

// Per-minute / per-hour suffixes mark congestion or idle fees, NOT kWh prices.
// Tesla's TOU pricing sections lead with "Congestion fees (up to) $0.50/min", so any
// $/kWh extraction in those windows must skip per-time values or it reports the fee as a price.
const PER_TIME_SUFFIX = /^\s*(?:\/|per)?\s*(?:min|minute|mins|hr|hour)\b/i;

// Pulls every plausible $/kWh value out of a text window, skipping per-minute/hour fees.
// Returns values in document order, de-duplicated, with $/kWh-tagged values preferred first.
function kwhDollarsInWindow(window) {
  const tagged = [];
  const untagged = [];
  for (const match of window.matchAll(/\$\s*([0-9]+(?:\.[0-9]{1,3})?)/g)) {
    const after = window.slice((match.index ?? 0) + match[0].length);
    if (PER_TIME_SUFFIX.test(after)) continue; // congestion/idle fee — not a kWh rate
    const value = parseDollarValue(match[1]);
    if (value === null) continue;
    const isKwh = /^\s*(?:\/|per)?\s*(?:kwh|kw\s*h|kilowatt[-\s]?hour)/i.test(after);
    (isKwh ? tagged : untagged).push(value);
  }
  const ordered = [...tagged, ...untagged];
  return ordered.filter((v, i) => ordered.indexOf(v) === i);
}

function firstMoneyAfter(text, labels, unitPattern = '(?:kwh|kw h|kilowatt[-\\s]?hour)') {
  const normalized = normalizeText(text);
  const wantsPerTime = /min|\bhr\b/i.test(unitPattern);
  for (const label of labels) {
    const index = normalized.toLowerCase().indexOf(label.toLowerCase());
    if (index < 0) continue;
    const slice = normalized.slice(index, index + 700);
    let value = null;
    if (wantsPerTime) {
      // Congestion / idle fee lookups: take the first $X tagged with the requested per-time unit.
      const match = slice.match(new RegExp(`\\$\\s*([0-9]+(?:\\.[0-9]{1,3})?)\\s*(?:\\/|per)?\\s*${unitPattern}`, 'i'));
      value = match ? parseDollarValue(match[1]) : null;
    } else {
      // $/kWh lookups: prefer a kWh-tagged value, else the first $X that is NOT a per-time fee.
      const tagged = slice.match(new RegExp(`\\$\\s*([0-9]+(?:\\.[0-9]{1,3})?)\\s*(?:\\/|per)?\\s*${unitPattern}`, 'i'));
      value = tagged ? parseDollarValue(tagged[1]) : (kwhDollarsInWindow(slice)[0] ?? null);
    }
    if (value !== null) return { value, label, evidence: slice.slice(0, 300).replace(/\s+/g, ' ').trim(), lowPriceId: lowPriceId(value) };
  }
  return null;
}

// Collects all distinct plausible kWh prices within a section window (for TOD bar-chart pages).
// Returns { offPeak, peak } where offPeak = min and peak = max (null if only one price found).
function sectionPriceRange(text, labels) {
  const normalized = normalizeText(text);
  for (const label of labels) {
    const index = normalized.toLowerCase().indexOf(label.toLowerCase());
    if (index < 0) continue;
    // Find the next section boundary (another "Pricing for" heading or end of relevant window).
    const nextSection = normalized.toLowerCase().indexOf('pricing for', index + label.length);
    const window = normalized.slice(index, nextSection > 0 ? Math.min(nextSection, index + 800) : index + 800);
    const prices = kwhDollarsInWindow(window);
    if (!prices.length) continue;
    const offPeak = Math.min(...prices);
    const peak = Math.max(...prices);
    return { offPeak, peak: peak !== offPeak ? peak : null };
  }
  return null;
}

export function inferPrices(text, html = '') {
  const normalized = normalizeText(`${text}\n${html}`);
  const candidates = extractPriceCandidates(normalized);

  const MEMBER_LABELS = [
    'Pricing for Tesla & Members',
    'Pricing for Tesla and Members',
    'Tesla & Members',
    'Teslas and Members',
    'Tesla and Members',
    'Tesla/Member',
    'Members',
    'Tesla drivers',
    'Tesla vehicles'
  ];
  const NON_MEMBER_LABELS = [
    'Pricing for Non-Tesla',
    'Pricing for Non-Members',
    'Non-Tesla',
    'Non Tesla',
    'Non Members',
    'Non-Members',
    'Other EVs',
    'NACS partners'
  ];

  const member = firstMoneyAfter(normalized, MEMBER_LABELS);
  const nonMember = firstMoneyAfter(normalized, NON_MEMBER_LABELS);
  const congestion = firstMoneyAfter(normalized, ['Congestion fees', 'Congestion fee'], '(?:min|minute)');
  const fallbackMember = !member ? bestCandidate(candidates, 'member') : null;
  const fallbackNonMember = !nonMember && /non[-\s]?tesla|non[-\s]?member|other ev|nacs partner/i.test(normalized)
    ? bestCandidate(candidates.filter(c => c.price !== (member?.value ?? null)), 'nonMember')
    : null;
  const memberEvidence = member || (fallbackMember ? { value: fallbackMember.price, label: 'best scored $/kWh candidate', evidence: fallbackMember.evidence, lowPriceId: fallbackMember.lowPriceId } : null);
  const nonMemberEvidence = nonMember || (fallbackNonMember ? { value: fallbackNonMember.price, label: 'best scored non-Tesla $/kWh candidate', evidence: fallbackNonMember.evidence, lowPriceId: fallbackNonMember.lowPriceId } : null);
  const bestObserved = [memberEvidence?.value, nonMemberEvidence?.value].filter(v => typeof v === 'number').sort((a, b) => a - b)[0] ?? null;

  // Time-of-day pricing: collect all prices in each section to find peak vs off-peak.
  const memberRange = memberEvidence ? sectionPriceRange(normalized, MEMBER_LABELS) : null;
  const nonMemberRange = nonMemberEvidence ? sectionPriceRange(normalized, NON_MEMBER_LABELS) : null;

  return {
    memberPricePerKwh: memberEvidence?.value ?? null,
    memberPeakPricePerKwh: memberRange?.peak ?? null,
    nonMemberPricePerKwh: nonMemberEvidence?.value ?? null,
    nonMemberPeakPricePerKwh: nonMemberRange?.peak ?? null,
    congestionFeePerMinuteMax: congestion?.value ?? null,
    lowestObservedPricePerKwh: bestObserved,
    lowPriceId: lowPriceId(bestObserved),
    priceExtractionVersion: 'tesla-public-v3-site-diagnostics',
    priceCandidateCount: candidates.length,
    priceEvidence: { member: memberEvidence, nonMember: nonMemberEvidence, congestion, candidates: candidates.slice(0, 8) }
  };
}

export function inferAvailability(text, station = {}) {
  const normalized = normalizeText(text);
  const totalFromStation = typeof station.stalls === 'number' ? station.stalls : null;
  const ofTotalMatch = normalized.match(/(\d+)\s+(?:of|\/)\s+(\d+)\s+(?:stalls?|chargers?|posts?)\s+available/i)
    || normalized.match(/available\s+(?:stalls?|chargers?|posts?)\s*[:\-]?\s*(\d+)\s+(?:of|\/)\s+(\d+)/i);
  const availableOnlyMatch = normalized.match(/(\d+)\s+(?:stalls?|chargers?|posts?)\s+available/i)
    || normalized.match(/available\s+(?:stalls?|chargers?|posts?)\s*[:\-]?\s*(\d+)/i);
  const availableStalls = ofTotalMatch ? Number(ofTotalMatch[1]) : availableOnlyMatch ? Number(availableOnlyMatch[1]) : null;
  const totalStalls = ofTotalMatch ? Number(ofTotalMatch[2]) : totalFromStation;
  const utilizationPct = typeof availableStalls === 'number' && typeof totalStalls === 'number' && totalStalls > 0
    ? Number(((totalStalls - availableStalls) / totalStalls).toFixed(4))
    : null;
  const availabilityLabel = /temporarily\s+unavailable|out\s+of\s+service/i.test(normalized)
    ? 'unavailable'
    : /limited\s+(?:stalls?|chargers?|availability)/i.test(normalized)
      ? 'limited'
      : /full|no\s+(?:stalls?|chargers?)\s+available/i.test(normalized)
        ? 'full'
        : typeof availableStalls === 'number'
          ? 'available'
          : null;
  return { availableStalls, totalStalls, utilizationPct, availabilityLabel };
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function extractTitle(html) {
  const match = String(html || '').match(/<title[^>]*>(.*?)<\/title>/is);
  return match ? normalizeText(match[1]) : null;
}

function hasAny(text, patterns) {
  return patterns.some(pattern => pattern.test(text));
}

export function inferSiteDetails({ bodyText = '', html = '', station = {}, url = '', candidateReason = '' } = {}) {
  const normalized = normalizeText(`${bodyText}\n${html}`);
  const lower = normalized.toLowerCase();
  const amenities = unique([
    hasAny(lower, [/restroom/, /toilet/, /bathroom/]) ? 'Restrooms' : null,
    hasAny(lower, [/wifi|wi-fi/]) ? 'Wi-Fi' : null,
    hasAny(lower, [/restaurant|food|dining|cafe|coffee/]) ? 'Food nearby' : null,
    hasAny(lower, [/shopping|retail|mall|market|grocery/]) ? 'Shopping nearby' : null,
    hasAny(lower, [/lodging|hotel|inn|motel/]) ? 'Lodging nearby' : null,
    hasAny(lower, [/parking/]) ? 'Parking' : null,
    hasAny(lower, [/trailer/]) ? 'Trailer friendly' : null,
    hasAny(lower, [/accessible|accessibility|ada/]) ? 'Accessible stalls' : null
  ]);
  const accessMatch = normalized.match(/(?:Open|Available)\s+24\/7/i)
    || normalized.match(/24\s*(?:hours|hrs?)/i)
    || normalized.match(/(?:Access|Hours)\s*[:\-]?\s*([^.;|]{3,80})/i);
  const directionsMatch = normalized.match(/(?:Located|Find us|Directions?)\s*[:\-]?\s*([^.;|]{10,140})/i);
  const chargerGeneration = typeof station.maxKw === 'number'
    ? station.maxKw >= 320 ? 'V4 / high-power capable' : station.maxKw >= 250 ? 'V3 high-power' : station.maxKw >= 150 ? 'Urban / V2-era power' : 'Power unknown'
    : null;

  return {
    pageTitle: extractTitle(html),
    candidateReason: candidateReason || null,
    canonicalUrl: url || null,
    address: station.address || null,
    city: station.city || null,
    state: station.state || null,
    coordinates: typeof station.lat === 'number' && typeof station.lng === 'number' ? { lat: station.lat, lng: station.lng } : null,
    stalls: typeof station.stalls === 'number' ? station.stalls : null,
    maxKw: typeof station.maxKw === 'number' ? station.maxKw : null,
    estimatedSiteKw: typeof station.estimatedSiteKw === 'number' ? station.estimatedSiteKw : null,
    chargerGeneration,
    amenities,
    accessHint: accessMatch ? normalizeText(accessMatch[0]) : null,
    directionsHint: directionsMatch ? normalizeText(directionsMatch[1] || directionsMatch[0]) : null,
    pageTextLength: normalized.length,
    publicDetailsFound: amenities.length > 0 || Boolean(accessMatch)
  };
}

function pricingTiersFromObject(value) {
  if (!value || typeof value !== 'object') return null;
  for (const key of ['chargerPricing', 'pricing', 'chargingPricing', 'priceDetails']) {
    if (Array.isArray(value[key])) return value[key];
  }
  return null;
}

function findPricingObjects(root, maxDepth = 10) {
  const found = [];
  const seen = new Set();
  const visit = (value, depth) => {
    if (!value || typeof value !== 'object' || depth > maxDepth || seen.has(value)) return;
    seen.add(value);
    if (pricingTiersFromObject(value)) found.push(value);
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
      return;
    }
    for (const child of Object.values(value)) visit(child, depth + 1);
  };
  visit(root, 0);
  return found;
}

function parseHistogramPricing(root) {
  const found = [];
  const seen = new Set();
  const visit = (value, depth = 0) => {
    if (!value || typeof value !== 'object' || depth > 12 || seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value.chargerHistogramData)) {
      for (const chart of value.chargerHistogramData) {
        const label = String(chart?.chargingLabel || chart?.label || chart?.title || '').toLowerCase();
        const membershipType = /non.?tesla|all ev|other ev|non.?member/i.test(label)
          ? 'non_tesla'
          : /tesla|member/i.test(label) ? 'member' : null;
        if (!membershipType) continue;
        const labels = Array.isArray(chart?.data?.labels) ? chart.data.labels.map(v => String(v)) : [];
        const datasets = Array.isArray(chart?.data?.datasets) ? chart.data.datasets : [];
        const regionLabels = Array.isArray(chart?.regionLabels) ? chart.regionLabels : [];
        for (const dataset of datasets) {
          const values = Array.isArray(dataset?.data) ? dataset.data : [];
          if (!labels.length || !values.length) continue;
          const slots = labels.map((time, index) => {
            const rawValue = values[index];
            const numericValue = typeof rawValue === 'number' && Number.isFinite(rawValue) ? rawValue : null;
            // Only call a dataset value a price when the payload explicitly supplies a
            // plausible dollar/kWh value. Tesla also uses normalized bar heights here.
            const explicitPrice = numericValue != null && numericValue > 0 && numericValue <= 2.5
              && /price|rate|kwh|cost|charging/i.test(String(dataset?.label || ''));
            return {
              time,
              slotIndex: index,
              barValue: numericValue,
              pricePerKwh: explicitPrice ? Number(numericValue.toFixed(4)) : null
            };
          });
          found.push({
            membershipType,
            sectionLabel: chart?.chargingLabel || chart?.label || null,
            datasetLabel: dataset?.label || null,
            slots,
            axisLabels: Array.isArray(value.axisLabels) ? value.axisLabels : [],
            regionLabels: regionLabels.map(item => ({
              index: typeof item?.index === 'number' ? item.index : null,
              label: item?.value?.label || item?.value?.name || null,
              currencyCode: item?.value?.currencyCode || null,
              price: typeof item?.value?.price === 'number' ? item.value.price : null,
              text: typeof item?.value === 'string' ? item.value : null
            }))
          });
        }
      }
    }
    if (Array.isArray(value)) for (const item of value) visit(item, depth + 1);
    else for (const child of Object.values(value)) visit(child, depth + 1);
  };
  visit(root);
  // Prefer one schedule per membership type, preserving the chart's original order.
  const output = {};
  for (const chart of found) {
    if (!output[chart.membershipType] || chart.slots.length > output[chart.membershipType].slots.length) {
      output[chart.membershipType] = chart;
    }
  }
  return output;
}

function parseNextPricingObject(loc) {
  const pricing = pricingTiersFromObject(loc);
  if (!pricing) return null;

  let memberPrice = null;
  let memberPeakPrice = null;
  let nonMemberPrice = null;
  let nonMemberPeakPrice = null;
  let congestionFee = null;
  const timeOfDayPricing = parseHistogramPricing(loc);

  for (const tier of pricing) {
    const label = String(tier?.chargingLabel || tier?.label || tier?.title || tier?.name || '').toLowerCase();
    const isMember = /tesla owner|tesla.*member|member.*tesla|charging fees for tesla|tesla vehicle/i.test(label);
    const isNonMember = /non.?tesla|non.?member|all ev|other ev/i.test(label);
    if (!isMember && !isNonMember) continue;
    const details = Array.isArray(tier?.pricingDetails) ? tier.pricingDetails
      : Array.isArray(tier?.details) ? tier.details
      : Array.isArray(tier?.rates) ? tier.rates
      : [];
    const rates = details
      .map(d => parseDollarValue(String(d?.rate ?? d?.price ?? d?.amount ?? '')))
      .filter(v => v != null);
    if (!rates.length) continue;
    const offPeak = Math.min(...rates);
    const peak = Math.max(...rates);
    if (isMember && memberPrice == null) {
      memberPrice = offPeak;
      memberPeakPrice = peak !== offPeak ? peak : null;
    } else if (isNonMember && nonMemberPrice == null) {
      nonMemberPrice = offPeak;
      nonMemberPeakPrice = peak !== offPeak ? peak : null;
    }
  }

  const currentRate = parseDollarValue(String(loc.currentRate ?? loc.currentPrice ?? loc.pricePerKwh ?? ''));
  if (memberPrice == null && currentRate != null) memberPrice = currentRate;

  const congestionRaw = String(loc.congestionFees ?? loc.idleFees ?? loc.congestionFee ?? '');
  const congestionMatch = congestionRaw.match(/\$(\d+(?:\.\d+)?)\s*\/\s*min/i);
  if (congestionMatch) congestionFee = parseDollarValue(congestionMatch[1]);

  if (memberPrice == null && nonMemberPrice == null) return null;
  return { memberPrice, memberPeakPrice, nonMemberPrice, nonMemberPeakPrice, congestionFee, timeOfDayPricing };
}

export function deriveSchedulePriceRange(charts, membershipType) {
  const values = Object.values(charts || {})
    .filter(chart => chart?.membershipType === membershipType)
    .flatMap(chart => Array.isArray(chart.slots) ? chart.slots : [])
    .map(slot => Number(slot?.pricePerKwh))
    .filter(value => Number.isFinite(value) && value > 0 && value <= 2.5);
  if (!values.length) return { min: null, max: null, samples: 0 };
  return {
    min: Number(Math.min(...values).toFixed(4)),
    max: Number(Math.max(...values).toFixed(4)),
    samples: values.length
  };
}

export function extractNextData(html) {
  try {
    const match = String(html || '').match(/<script[^>]+id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    if (!match) return null;
    const data = JSON.parse(match[1]);
    const props = data?.props?.pageProps ?? data?.props ?? data;

    const preferred = [
      props?.location,
      props?.supercharger,
      props?.data,
      props?.locationDetails,
      props?.site
    ].filter(Boolean);

    const candidates = [...preferred, ...findPricingObjects(props)]
      .filter((value, index, array) => array.indexOf(value) === index);

    const histogramPricing = parseHistogramPricing(props);
    for (const candidate of candidates) {
      const parsed = parseNextPricingObject(candidate);
      if (parsed) return { ...parsed, timeOfDayPricing: Object.keys(parsed.timeOfDayPricing || {}).length ? parsed.timeOfDayPricing : histogramPricing, source: '__NEXT_DATA__' };
    }
    return Object.keys(histogramPricing).length ? { memberPrice: null, memberPeakPrice: null, nonMemberPrice: null, nonMemberPeakPrice: null, congestionFee: null, timeOfDayPricing: histogramPricing, source: '__NEXT_DATA__' } : null;
  } catch {
    return null;
  }
}

export function classifySiteContent({ bodyText = '', html = '', status = 0, finalUrl = '' } = {}) {
  const rawHtml = String(html || '');
  const normalized = normalizeText(`${bodyText}\n${html}`);
  const pageNotFound = status === 404 || /page not found|\b404\b|location not found/i.test(normalized);

  const superchargerUrl = /tesla\.com\/findus\/location\/supercharger\/[^/?#]+/i.test(finalUrl);
  // A real, rendered Supercharger page ships the SSR data island and/or charging copy.
  const hasNextData = /id="__NEXT_DATA__"/i.test(rawHtml);
  const locationContent = /supercharger/i.test(normalized) && /tesla|charging|stalls?|kwh/i.test(normalized);
  const hasRealContent = hasNextData || locationContent;

  const rateLimited = status === 429;
  // Definitive interstitial / deny copy — this text only appears when Akamai is actively
  // blocking the request, so it is a block signal on its own regardless of page content.
  const challengeText = /access denied|request blocked|pardon our interruption|verify you are human|captcha|enable javascript and cookies to continue|just a moment\.\.\.|checking your browser/i.test(normalized);
  // Akamai Bot Manager ships its sensor cookies (_abck / ak_bmsc) and bot-manager script on
  // EVERY protected tesla.com page, including valid ones — so these artifacts only indicate a
  // block when the page rendered no real Supercharger content (i.e. the challenge bootstrap page).
  const akamaiArtifacts = /_abck|ak_bmsc|akamai[\s\S]{0,400}?bot|please enable cookies|enable javascript.*cookies/i.test(rawHtml)
    || /ray id[:\s]+[a-f0-9]{10,}/i.test(normalized);
  // Akamai's interstitial comes back as HTTP 200 with little more than this footer and scripts.
  const akamaiInterstitial = /powered and protected by/i.test(normalized);
  const akamaiChallenge = challengeText || ((akamaiArtifacts || akamaiInterstitial) && !hasRealContent);

  const blocked = status === 403 || rateLimited || akamaiChallenge;
  const validTeslaLocation = status >= 200 && status < 300 && !pageNotFound && !blocked && superchargerUrl && locationContent;
  return {
    status,
    pageNotFound,
    blocked,
    rateLimited,
    akamaiChallenge,
    hasRealContent,
    validTeslaLocation,
    contentSignal: pageNotFound ? 'not_found' : rateLimited ? 'rate_limited' : akamaiChallenge ? 'akamai_challenge' : blocked ? 'blocked' : validTeslaLocation ? 'tesla_location_page' : 'unknown'
  };
}
