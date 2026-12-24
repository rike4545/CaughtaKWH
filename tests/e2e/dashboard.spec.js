import { expect, test } from '@playwright/test';

const stations = [
  {
    id: 'lakegrovenysupercharger',
    name: 'Lake Grove Supercharger',
    city: 'Lake Grove',
    state: 'NY',
    address: 'Smith Haven Mall, Lake Grove, NY',
    lat: 40.8584,
    lng: -73.1162,
    stalls: 12,
    maxKw: 250,
    lastScrapedAt: '2026-09-25T20:00:00Z',
    lastSuccessfulScrapeAt: '2026-09-25T20:00:00Z',
    lastScrapeHadPrice: true
  },
  {
    id: 'smithtown',
    name: 'Smithtown Supercharger',
    city: 'Smithtown',
    state: 'NY',
    address: 'Main Street, Smithtown, NY',
    lat: 40.8559,
    lng: -73.2007
  },
  {
    id: 'lakewoodco',
    name: 'Lakewood Supercharger',
    city: 'Lakewood',
    state: 'CO',
    address: 'Denver West, Lakewood, CO',
    lat: 39.7047,
    lng: -105.0814
  }
];

const predictions = [
  {
    stationId: 'lakegrovenysupercharger',
    membershipType: 'member',
    latestObservedPrice: 0.30,
    latestObservedAt: new Date().toISOString(),
    latestObservationAgeHours: 0.2,
    isCurrentPrice: true,
    expectedPrice: 0.27,
    averageObservedPrice: 0.30,
    bestHour: 2,
    bestMinute: 0,
    sampleCount: 10,
    slots: []
  },
  {
    stationId: 'smithtown',
    membershipType: 'member',
    latestObservedPrice: 0.34,
    latestObservedAt: new Date().toISOString(),
    latestObservationAgeHours: 0.3,
    isCurrentPrice: true,
    expectedPrice: 0.31,
    averageObservedPrice: 0.34,
    sampleCount: 8,
    slots: []
  }
];

const history = [
  {
    capturedAt: new Date().toISOString(),
    memberPricePerKwh: 0.30,
    nonMemberPricePerKwh: 0.42,
    congestionFeePerMinuteMax: 0.50
  }
];

// Lakewood has only a listed price; Lake Grove also has a recent observation, which must win.
const listedPrices = { prices: {
  lakewoodco: { pricePerKwh: 0.57, confirmedOn: '2026-10-13' },
  lakegrovenysupercharger: { pricePerKwh: 0.99, confirmedOn: '2026-10-13' }
} };

async function mockData(page) {
  await page.route('**/data/stations.json*', route => route.fulfill({ json: stations }));
  await page.route('**/data/predictions.json*', route => route.fulfill({ json: predictions }));
  await page.route('**/data/listed-prices.json*', route => route.fulfill({ json: listedPrices }));
  await page.route('**/data/dashboard-health.json*', route => route.fulfill({ json: { summary: {}, improvementQueue: [], refreshTargets: [], statePriorities: [] } }));
  await page.route('**/data/history/lakegrovenysupercharger.json*', route => route.fulfill({ json: history }));
  await page.route('**/data/history/smithtown.json*', route => route.fulfill({ json: [] }));
  await page.route('**/data/history/none.json*', route => route.fulfill({ json: [] }));
}

test.beforeEach(async ({ page }) => {
  await mockData(page);
  await page.goto('/');
});

test('search ranks the strongest charger match first', async ({ page }) => {
  const search = page.getByLabel('Search station, city, state, address, or station ID');
  await search.fill('Lake Grove');

  const results = page.locator('#charger-results button');
  await expect(results).toHaveCount(1);
  await expect(results.first()).toContainText('Lake Grove Supercharger');
  await expect(page.getByRole('status')).toContainText('1 matching chargers');
});

test('dashboard navigation switches views and supports browser Back/Forward', async ({ page }) => {
  await page.getByRole('button', { name: 'Transparency' }).click();
  await expect(page.getByRole('heading', { name: 'How much of the network is publicly priced?' })).toBeVisible();
  await expect(page).toHaveURL(/view=transparency/);

  await page.getByRole('button', { name: 'System health' }).click();
  await expect(page.getByRole('heading', { name: 'The system is learning in public' })).toBeVisible();
  await expect(page).toHaveURL(/view=health/);

  await page.goBack();
  await expect(page.getByRole('heading', { name: 'How much of the network is publicly priced?' })).toBeVisible();
  await expect(page).toHaveURL(/view=transparency/);

  await page.goForward();
  await expect(page.getByRole('heading', { name: 'The system is learning in public' })).toBeVisible();

  await page.getByRole('button', { name: 'Find chargers', exact: true }).click();
  await expect(page.getByText('Find chargers nearby')).toBeVisible();
  await expect(page).not.toHaveURL(/view=/);

  await page.getByRole('button', { name: /Compare/ }).click();
  await expect(page.getByRole('heading', { name: 'Compare the stops that actually fit your session' })).toBeVisible();
  await expect(page).toHaveURL(/view=compare/);
});

test('dashboard view deep links open the requested view directly', async ({ page }) => {
  await page.goto('/?view=health');
  await expect(page.getByRole('heading', { name: 'The system is learning in public' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'System health' })).toHaveAttribute('aria-current', 'page');

  await page.goto('/?view=transparency');
  await expect(page.getByRole('heading', { name: 'How much of the network is publicly priced?' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Transparency' })).toHaveAttribute('aria-current', 'page');
});

test('selected charger exposes pricing and charge-cost estimate', async ({ page }) => {
  const search = page.getByLabel('Search station, city, state, address, or station ID');
  await search.fill('Lake Grove');
  await page.getByRole('button', { name: /Lake Grove Supercharger/ }).click();

  await expect(page.locator('.content').getByRole('heading', { name: 'Lake Grove Supercharger' }).first()).toBeVisible();
  await expect(page.locator('.priceMatrix').getByText('$0.30/kWh')).toBeVisible();
  await expect(page.getByRole('heading', { name: /to 80%/ })).toContainText('$9.00');

  await page.getByLabel('Arrive at (%)').fill('20');
  await page.getByLabel('Charge to (%)').fill('80');
  await expect(page.getByRole('heading', { name: /to 80%/ })).toContainText('$13.50');
});


test('favorites persist and recently viewed chargers are surfaced', async ({ page }) => {
  const search = page.getByLabel('Search station, city, state, address, or station ID');
  await search.fill('Lake Grove');
  await page.getByRole('button', { name: /Lake Grove Supercharger/ }).click();
  await page.locator('.favoriteButton').click();

  await expect(page.locator('.favoriteButton')).toHaveAttribute('aria-pressed', 'true');
  await page.reload();

  await expect(page.getByText('Favorites')).toBeVisible();
  await expect(page.locator('.savedGroup').filter({ hasText: 'Favorites' })).toContainText('Lake Grove Supercharger');
  await expect(page.locator('.savedGroup').filter({ hasText: 'Recently viewed' })).toContainText('Lake Grove Supercharger');
});

test('two chargers can be compared with session-cost estimates', async ({ page }) => {
  const search = page.getByLabel('Search station, city, state, address, or station ID');

  await search.fill('Lake Grove');
  await page.getByRole('button', { name: /Lake Grove Supercharger/ }).click();
  await page.locator('.compareButton').click();

  await search.fill('Smithtown');
  await page.getByRole('button', { name: /Smithtown Supercharger/ }).click();
  await page.locator('.compareButton').click();

  await page.getByRole('button', { name: /Compare \(2\)/ }).click();
  await expect(page.getByRole('heading', { name: 'Compare the stops that actually fit your session' })).toBeVisible();
  await expect(page.locator('.comparisonCard')).toHaveCount(2);
  await expect(page.locator('.comparisonCard').filter({ hasText: 'Lake Grove Supercharger' })).toContainText('$13.50');
  await expect(page.locator('.comparisonCard').filter({ hasText: 'Smithtown Supercharger' })).toContainText('$15.30');

  await page.getByLabel('Energy needed this session').fill('20');
  await expect(page.locator('.comparisonCard').filter({ hasText: 'Lake Grove Supercharger' })).toContainText('$6.00');
  await expect(page.locator('.comparisonCard').filter({ hasText: 'Smithtown Supercharger' })).toContainText('$6.80');
});

test('Department of Energy prices are shown as listed, not live', async ({ page }) => {
  const search = page.getByLabel('Search station, city, state, address, or station ID');
  await search.fill('Lakewood');
  const result = page.getByRole('button', { name: /Lakewood Supercharger/ });
  await expect(result).toContainText('Listed $0.57');
  await result.click();
  const notice = page.getByRole('note', { name: 'Listed price, not live' });
  await expect(notice).toContainText('Listed, not live: $0.57/kWh');
  await expect(notice).toContainText('Oct 13, 2026');
  await expect(page.locator('.priceMatrix')).not.toContainText('0.57');

  await search.fill('Lake Grove');
  await page.getByRole('button', { name: /Lake Grove Supercharger/ }).click();
  await expect(page.locator('.priceMatrix').getByText('$0.30/kWh')).toBeVisible();
  await expect(notice).toHaveCount(0);
});
