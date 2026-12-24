import assert from 'node:assert/strict';
import { classifySiteContent, deriveSchedulePriceRange, extractNextData, inferAvailability, inferPrices, inferSiteDetails, stationCandidates } from './teslaSiteParser.mjs';

const fixture = `
  <section>
    <h3>Pricing for Tesla &amp; Members</h3>
    <p>$0.29 / kWh</p>
    <h3>Pricing for Non-Tesla</h3>
    <p>$0.39 / kWh</p>
    <h3>Congestion fee</h3>
    <p>$1.00 / min</p>
    <p>2 of 8 stalls available</p>
    <p>Open 24/7. Restrooms, Wi-Fi, restaurants and shopping nearby. Trailer friendly.</p>
  </section>
`;

const prices = inferPrices(fixture);
if (prices.memberPricePerKwh !== 0.29) throw new Error(`Member parser failed, expected 0.29 got ${prices.memberPricePerKwh}`);
if (prices.nonMemberPricePerKwh !== 0.39) throw new Error(`Non-member parser failed, expected 0.39 got ${prices.nonMemberPricePerKwh}`);
if (prices.congestionFeePerMinuteMax !== 1) throw new Error(`Congestion parser failed, expected 1 got ${prices.congestionFeePerMinuteMax}`);
if (prices.lowPriceId !== 'low_under_030_kwh') throw new Error(`Low-price flag failed, got ${prices.lowPriceId}`);

const availability = inferAvailability(fixture, { stalls: 8 });
if (availability.availableStalls !== 2) throw new Error(`Availability parser failed, expected 2 got ${availability.availableStalls}`);
if (availability.totalStalls !== 8) throw new Error(`Total stalls parser failed, expected 8 got ${availability.totalStalls}`);
if (availability.utilizationPct !== 0.75) throw new Error(`Utilization parser failed, expected 0.75 got ${availability.utilizationPct}`);

const details = inferSiteDetails({
  bodyText: fixture,
  html: '<title>Lake Grove Supercharger | Tesla</title>',
  station: { address: '313 Smith Haven Mall', city: 'Lake Grove', state: 'NY', stalls: 8, maxKw: 250, lat: 40.86, lng: -73.13 },
  url: 'https://www.tesla.com/findus/location/supercharger/404914',
  candidateReason: 'station_id'
});
if (details.pageTitle !== 'Lake Grove Supercharger | Tesla') throw new Error(`Title parser failed, got ${details.pageTitle}`);
if (!details.amenities.includes('Restrooms')) throw new Error('Amenity parser missed restrooms');
if (!details.amenities.includes('Trailer friendly')) throw new Error('Amenity parser missed trailer-friendly hint');
if (details.chargerGeneration !== 'V3 high-power') throw new Error(`Charger generation failed, got ${details.chargerGeneration}`);

const blocked = classifySiteContent({ bodyText: 'Access Denied You do not have permission to access this page', status: 403, finalUrl: 'https://www.tesla.com/findus/location/supercharger/LakeGroveNYsupercharger' });
if (!blocked.blocked) throw new Error('Blocked Tesla page was not classified as blocked');
if (blocked.validTeslaLocation) throw new Error('Blocked Tesla page should not be treated as a valid station page');

const rateLimited = classifySiteContent({ bodyText: 'Too many requests', status: 429, finalUrl: 'https://www.tesla.com/findus/location/supercharger/LakeGroveNYsupercharger' });
if (!rateLimited.rateLimited || rateLimited.contentSignal !== 'rate_limited') throw new Error('Rate-limited Tesla page was not classified correctly');

const redirectedHome = classifySiteContent({ bodyText: 'Tesla electric vehicles and energy', status: 200, finalUrl: 'https://www.tesla.com/' });
if (redirectedHome.validTeslaLocation) throw new Error('Tesla homepage redirect should not be accepted as a Supercharger page');

const validLocation = classifySiteContent({ bodyText: 'Tesla Supercharger charging stalls and pricing per kWh', status: 200, finalUrl: 'https://www.tesla.com/findus/location/supercharger/LakeGroveNYsupercharger' });
if (!validLocation.validTeslaLocation) throw new Error('Valid Tesla Supercharger page was not recognized');

const numericLocation = classifySiteContent({ bodyText: 'Tesla Supercharger 404914 charging stalls', status: 200, finalUrl: 'https://www.tesla.com/findus/location/supercharger/404914' });
if (numericLocation.pageNotFound || !numericLocation.validTeslaLocation) throw new Error('Numeric location ID containing 404 was mistaken for a missing page');

// A valid, fully-rendered Supercharger page still carries Akamai's sensor cookie names in its
// inline bot-manager script. That artifact must NOT be mistaken for a block, or fetch-first
// pricing extraction never runs and every Akamai-protected page looks blocked.
const validWithAkamaiSensor = classifySiteContent({
  html: '<html><head><script>bmak.startTracking();var _abck="0~-1~..."; ak_bmsc=true;</script><script id="__NEXT_DATA__">{"props":{"pageProps":{}}}</script></head><body>Tesla Supercharger charging stalls and pricing per kWh</body></html>',
  status: 200,
  finalUrl: 'https://www.tesla.com/findus/location/supercharger/LakeGroveNYsupercharger'
});
if (validWithAkamaiSensor.blocked) throw new Error('Valid Supercharger page with Akamai sensor script was wrongly classified as blocked');
if (!validWithAkamaiSensor.validTeslaLocation) throw new Error('Valid Supercharger page with Akamai sensor script was not recognized');

// A genuine Akamai challenge page: sensor artifacts present, but no real Supercharger content.
const akamaiChallengePage = classifySiteContent({
  html: '<html><head><script>var _abck="0~...";</script></head><body>Please enable JavaScript and cookies to continue</body></html>',
  status: 200,
  finalUrl: 'https://www.tesla.com/findus/location/supercharger/LakeGroveNYsupercharger'
});
if (!akamaiChallengePage.blocked || akamaiChallengePage.contentSignal !== 'akamai_challenge') throw new Error('Akamai challenge bootstrap page was not classified as a challenge');
if (akamaiChallengePage.validTeslaLocation) throw new Error('Akamai challenge page should not be treated as a valid station page');


// NEXT_DATA schema drift: pricing can move deeper than pageProps.location.
const nestedNextData = extractNextData(`
  <script id="__NEXT_DATA__" type="application/json">
    {"props":{"pageProps":{"payload":{"locationDetails":{"chargingPricing":[
      {"title":"Charging fees for Tesla vehicles","rates":[{"amount":"$0.28 / kWh"},{"amount":"$0.36 / kWh"}]},
      {"title":"Pricing for Non-Tesla","rates":[{"amount":"$0.41 / kWh"}]}
    ]}}}}}
  </script>
`);
if (!nestedNextData) throw new Error('Nested NEXT_DATA pricing was not discovered');
if (nestedNextData.memberPrice !== 0.28 || nestedNextData.memberPeakPrice !== 0.36) {
  throw new Error(`Nested member pricing failed: ${JSON.stringify(nestedNextData)}`);
}
if (nestedNextData.nonMemberPrice !== 0.41) {
  throw new Error(`Nested non-member pricing failed: ${JSON.stringify(nestedNextData)}`);
}

const candidates = stationCandidates({
  id: '404914',
  name: 'Lake Grove, NY Supercharger',
  city: 'Lake Grove',
  state: 'NY'
});
if (!candidates.some(candidate => candidate.url.endsWith('/404914'))) throw new Error('Numeric Tesla location ID candidate was not generated');
if (!candidates.some(candidate => candidate.reason === 'city_state_slug')) throw new Error('City/state fallback candidate was not generated');


const histogramData = extractNextData(`
  <script id="__NEXT_DATA__" type="application/json">
    {\"props\":{\"pageProps\":{\"location\":{
      \"chargerPricing\":[
        {\"chargingLabel\":\"Charging Fees for Tesla Owner\",\"pricingDetails\":[{\"label\":\"Base Rate\",\"rate\":\"$0.46/kWh\"}]},
        {\"chargingLabel\":\"Charging Fees for All EVs\",\"pricingDetails\":[{\"label\":\"Base Rate\",\"rate\":\"$0.68/kWh\"}]}
      ],
      \"chargerHistogramData\":[
        {\"chargingLabel\":\"Pricing for Tesla & Members\",\"data\":{\"labels\":[\"4AM\",\"5AM\",\"6AM\"],\"datasets\":[{\"label\":\"Price level\",\"data\":[0.32,0.46,0.52]}]}},
        {\"chargingLabel\":\"Pricing for Non-Tesla\",\"data\":{\"labels\":[\"4AM\",\"5AM\",\"6AM\"],\"datasets\":[{\"label\":\"Price level\",\"data\":[0.52,0.62,0.68]}]}}
      ]
    }}}}
  </script>
`);
if (!histogramData?.timeOfDayPricing?.member || !histogramData?.timeOfDayPricing?.non_tesla) {
  throw new Error('Tesla time-of-day pricing charts were not extracted by membership type');
}
if (histogramData.timeOfDayPricing.member.slots.length !== 3) {
  throw new Error('Tesla member pricing chart did not preserve every time slot');
}
if (histogramData.timeOfDayPricing.member.slots[2].pricePerKwh !== 0.52) {
  throw new Error('Explicit Tesla member chart prices were not retained');
}
if (histogramData.timeOfDayPricing.non_tesla.slots[2].pricePerKwh !== 0.68) {
  throw new Error('Explicit non-Tesla chart prices were not retained');
}
const memberScheduleRange = deriveSchedulePriceRange(histogramData.timeOfDayPricing, 'member');
const nonTeslaScheduleRange = deriveSchedulePriceRange(histogramData.timeOfDayPricing, 'non_tesla');
if (memberScheduleRange.min !== 0.32 || memberScheduleRange.max !== 0.52 || memberScheduleRange.samples !== 3) {
  throw new Error(`Member schedule range was not derived correctly: ${JSON.stringify(memberScheduleRange)}`);
}
if (nonTeslaScheduleRange.min !== 0.52 || nonTeslaScheduleRange.max !== 0.68 || nonTeslaScheduleRange.samples !== 3) {
  throw new Error(`Non-Tesla schedule range was not derived correctly: ${JSON.stringify(nonTeslaScheduleRange)}`);
}

console.log('Tesla pricing parser regression passed.');

// Akamai's HTTP 200 interstitial must count as a block so cooldowns and the circuit breaker apply.
const interstitial = { status: 200, finalUrl: 'https://www.tesla.com/findus/location/supercharger/1' };
assert.equal(classifySiteContent({ ...interstitial, html: '<body><script></script>Powered and protected by <a>Privacy</a></body>' }).blocked, true);
assert.equal(classifySiteContent({ ...interstitial, html: '<body>Tesla Supercharger, 12 stalls. Powered and protected by Privacy</body>' }).blocked, false);
