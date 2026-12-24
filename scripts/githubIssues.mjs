// Minimal GitHub REST client for the price-report workflow. Needs GITHUB_TOKEN and GITHUB_REPOSITORY.
export async function github(route, { method = 'GET', body } = {}) {
  const response = await fetch(`${process.env.GITHUB_API_URL || 'https://api.github.com'}/repos/${process.env.GITHUB_REPOSITORY}${route}`, {
    method,
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      'user-agent': 'CaughtaKWH',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error(`GitHub ${method} ${route} returned HTTP ${response.status}`);
  return response.json();
}

export async function githubPages(route) {
  const items = [];
  for (let page = 1; ; page += 1) {
    const batch = await github(`${route}${route.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
    items.push(...batch);
    if (batch.length < 100) return items;
  }
}
