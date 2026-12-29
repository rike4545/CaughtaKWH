// Pure helpers for community price reports (GitHub issues made with the price-report form).
import { createHash } from 'node:crypto';

const BOT = 'github-actions[bot]';
const DAY_MS = 86400000;
const PRICE_RANGE = { min: 0.05, max: 2.5 };
const CONGESTION_RANGE = { min: 0.01, max: 5 };

// Recognise a report by the form's own headings, so a missing label or edited title can't hide it.
export function isPriceReport(issue) {
  const body = String(issue?.body || '');
  return !issue?.pull_request && /^### Station\s*$/m.test(body) && /^### .*price \(\$\/kWh\)\s*$/im.test(body);
}

// Ties a reply to the exact text it answered, so an unedited report isn't answered again on every
// sweep and an approval can't carry over to a later edit.
export function replyMarker(body) {
  return `<!-- price-report-reply:${createHash('sha256').update(String(body || '')).digest('hex').slice(0, 16)} -->`;
}

// Issue forms render each field as "### Label\n\n<value>", empty = "_No response_".
export function parseForm(body) {
  const fields = {};
  for (const part of String(body || '').replace(/\r\n/g, '\n').split(/^###\s+/m).slice(1)) {
    const newline = part.indexOf('\n');
    if (newline < 0) continue;
    const value = part.slice(newline + 1).trim();
    fields[part.slice(0, newline).trim().toLowerCase()] = value === '' || /^_no response_$/i.test(value) ? null : value;
  }
  const find = needle => fields[Object.keys(fields).find(key => key.includes(needle))] ?? null;
  return {
    station: find('station'),
    memberPrice: find('member price'),
    memberPeak: find('member peak'),
    nonMemberPrice: find('non-tesla price'),
    nonMemberPeak: find('non-tesla peak'),
    congestion: find('congestion'),
    observedAt: find('when did you see'),
  };
}

// Reporter text is echoed in a public reply: keep it short, on one line and inert (no mentions or links).
function quote(value) {
  return `\`${String(value ?? '').replace(/[`\s]+/g, ' ').trim().slice(0, 120) || '(blank)'}\``;
}

function slugFromInput(value) {
  const url = String(value || '').match(/\/findus\/location\/supercharger\/([^?#/\s]+)/i)?.[1];
  return (url || String(value || '').trim()).toLowerCase();
}

function resolveStation(stations, input) {
  const slug = slugFromInput(input);
  if (!slug) return null;
  return stations.find(s => String(s.id).toLowerCase() === slug)
    || stations.find(s => slugFromInput(s.url) === slug)
    || null;
}

// A same-day report uses the submission time: a bare date would become midnight UTC.
function observationTime(observedAt, createdAt, now) {
  if (!observedAt) return { capturedAt: createdAt };
  const observed = new Date(observedAt);
  if (Number.isNaN(observed.getTime())) return { error: `Could not read the date ${quote(observedAt)}. Use YYYY-MM-DD, or leave it blank for today.` };
  if (observed.getTime() > now + DAY_MS) return { error: 'The observation date is in the future. Use today or an earlier date.' };
  if (now - observed.getTime() > 366 * DAY_MS) return { error: 'The observation date is more than a year old, so it will not be added. Report a more recent price.' };
  const iso = observed.toISOString();
  return { capturedAt: iso.slice(0, 10) >= createdAt.slice(0, 10) ? createdAt : iso };
}

const describe = (label, price, peak) => price == null ? null
  : `${label} **$${price.toFixed(2)}/kWh**${peak != null ? ` → $${peak.toFixed(2)} peak` : ''}`;

// What the bot and the maintainer have said about this exact report text.
export function reviewState(body, comments, owner) {
  const marker = replyMarker(body);
  const reply = comments.findIndex(comment => comment.user?.login === BOT && comment.body?.includes(marker));
  const approved = reply >= 0 && comments.slice(reply + 1)
    .some(comment => comment.user?.login?.toLowerCase() === owner?.toLowerCase() && /^\/approve\s*$/i.test(comment.body || ''));
  return { replied: reply >= 0, approved };
}

// A doubtful Google Form price becomes an issue in the same format, so it is held and approved the same way.
export function formReportIssue(observation, key) {
  const fields = {
    Station: observation.stationId,
    'Tesla / member price ($/kWh)': observation.memberPricePerKwh,
    'Non-Tesla price ($/kWh)': observation.nonMemberPricePerKwh,
    'Congestion fee ($/min)': observation.congestionFeePerMinuteMax,
    'When did you see this? (YYYY-MM-DD)': observation.capturedAt,
  };
  return {
    title: `Price report: ${observation.stationId} (Google Form)`,
    body: `${Object.entries(fields).map(([label, value]) => `### ${label}\n\n${value ?? '_No response_'}`).join('\n\n')}\n\n### Notes\n\nSent through the Google Form.\n\n${formMarker(key)}`,
  };
}

export function formMarker(key) {
  return `<!-- google-form-row:${createHash('sha256').update(key).digest('hex').slice(0, 16)} -->`;
}

// Returns { status: 'success', station, observation, message } or { status: 'error', message }.
export function evaluateReport(issue, stations, now = Date.now()) {
  const fail = message => ({ status: 'error', message });
  const form = parseForm(issue.body);
  const station = resolveStation(stations, form.station);
  if (!station) return fail(`Could not find a Supercharger matching ${quote(form.station)}. Use the CaughtaKWH station ID or the full Tesla page URL, then edit this issue to retry.`);

  const errors = [];
  const number = (value, { min, max }) => {
    if (value == null) return null;
    const input = String(value).trim();
    // Accept a plain decimal, optionally prefixed by $, but never strip signs or text.
    const parsed = /^\$?\s*(?:\d+(?:\.\d+)?|\.\d+)$/.test(input)
      ? Number(input.replace(/^\$\s*/, '')) : NaN;
    if (!Number.isFinite(parsed)) errors.push(`${quote(value)} is not a number`);
    else if (parsed < min || parsed > max) errors.push(`${parsed} is outside the plausible range ${min}–${max}`);
    else return Number(parsed.toFixed(3));
    return null;
  };
  const member = number(form.memberPrice, PRICE_RANGE);
  const memberPeak = number(form.memberPeak, PRICE_RANGE);
  const nonMember = number(form.nonMemberPrice, PRICE_RANGE);
  const nonMemberPeak = number(form.nonMemberPeak, PRICE_RANGE);
  const congestion = number(form.congestion, CONGESTION_RANGE);
  if (errors.length) return fail(`Some values could not be used:\n- ${errors.join('\n- ')}\n\nEdit this issue with corrected numbers to retry.`);

  if (member == null && nonMember == null) return fail('No usable price found. Fill in at least the Tesla/member or Non-Tesla price, then edit this issue to retry.');
  for (const [label, price, peak] of [['Tesla/member', member, memberPeak], ['Non-Tesla', nonMember, nonMemberPeak]]) {
    if (price != null && peak != null && peak < price) return fail(`The ${label} peak price ($${peak}) is lower than the off-peak price ($${price}). Peak should be the higher of the two.`);
  }

  const { capturedAt, error } = observationTime(form.observedAt, new Date(issue.created_at || now).toISOString(), now);
  if (error) return fail(error);
  const captured = new Date(capturedAt);
  const lowest = Math.min(...[member, nonMember].filter(value => value != null));

  return {
    status: 'success',
    station,
    observation: {
      stationId: station.id,
      capturedAt,
      localDate: capturedAt.slice(0, 10),
      localHour: captured.getHours(),
      localMinute: captured.getMinutes(),
      halfHourSlot: captured.getHours() * 2 + (captured.getMinutes() >= 30 ? 1 : 0),
      memberPricePerKwh: member,
      memberPeakPricePerKwh: memberPeak,
      nonMemberPricePerKwh: nonMember,
      nonMemberPeakPricePerKwh: nonMemberPeak,
      congestionFeePerMinuteMax: congestion,
      lowestObservedPricePerKwh: lowest,
      lowPriceId: lowest < 0.3 ? 'low_under_030_kwh' : null,
      priceExtractionVersion: 'community-report-v1',
      availableStalls: null,
      totalStalls: typeof station.stalls === 'number' ? station.stalls : null,
      utilizationPct: null,
      availabilityLabel: null,
      currency: 'USD',
      source: issue.user?.login === BOT ? 'community_form' : 'community_report',
      reportedBy: issue.user?.login === BOT ? 'anonymous (Google Form)' : issue.user?.login || 'community',
      reportIssue: issue.number,
      url: station.url || null,
    },
    message: `Added to **${station.name || station.id}** (${station.state || 'US'}): ${[
      describe('Tesla/member', member, memberPeak),
      describe('Non-Tesla', nonMember, nonMemberPeak),
      congestion != null ? `congestion **$${congestion.toFixed(2)}/min**` : null,
    ].filter(Boolean).join(' · ')}. It will appear on the site after the next deploy. Thank you for contributing to the public pricing record!`,
  };
}

// One observation per issue: an edited or re-read report replaces its earlier reading.
export function mergeObservation(history, observation) {
  return [...history.filter(row => row.reportIssue !== observation.reportIssue), observation]
    .sort((a, b) => Date.parse(a.capturedAt) - Date.parse(b.capturedAt));
}
