import { expect, test } from '@playwright/test';

import { publicRoutes } from './pages';
import { configuredSite, resolvePreviewPath, resolvePreviewUrl } from './support/site';

test('serves every baseline page with configured canonical and social metadata', async ({ page, request }) => {
  const manifest = await request.get(resolvePreviewPath('/site.webmanifest'));
  expect(manifest.ok()).toBe(true);
  const { name } = await manifest.json();
  expect(name).toMatch(/\S/u);

  for (const route of [...publicRoutes.filter((path) => path !== '/does-not-exist/'), '/admin/']) {
    await page.goto(resolvePreviewPath(route));

    const canonicalUrl = new URL(resolvePreviewPath(route), configuredSite).href;

    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonicalUrl);
    await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute('content', name);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', canonicalUrl);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
  }
});

test('links each public page to its site and publisher in a single JSON-LD graph', async ({ page }) => {
  const root = new URL(resolvePreviewPath('/'), configuredSite).href;
  const publisher = { '@id': root + '#publisher' };
  const website = { '@id': root + '#website' };
  for (const route of publicRoutes.filter((path) => path !== '/does-not-exist/')) {
    await page.goto(resolvePreviewPath(route));
    const script = page.locator('head script[type="application/ld+json"]');
    if (await page.locator('meta[name="robots"][content*="noindex"]').count()) {
      await expect(script).toHaveCount(0);
      continue;
    }
    await expect(script).toHaveCount(1);
    const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
    const nodes = JSON.parse(await script.innerText())['@graph'];
    expect(nodes).toContainEqual(expect.objectContaining({ ...publisher, url: root }));
    expect(nodes).toContainEqual(
      expect.objectContaining({ ...website, '@type': 'WebSite', publisher: expect.objectContaining(publisher) }),
    );
    const webpage = { '@id': canonical + '#webpage' };
    expect(nodes).toContainEqual(
      expect.objectContaining({
        ...webpage,
        url: canonical,
        isPartOf: website,
        '@type':
          route === '/about/'
            ? 'ProfilePage'
            : route === '/'
              ? 'WebPage'
              : expect.stringMatching(/^(WebPage|ProfilePage)$/u),
      }),
    );
    if (route === '/about/') {
      expect(nodes).toContainEqual(expect.objectContaining({ ...webpage, mainEntity: publisher }));
    }
    if (/^\/articles\/[^/]+\/$/u.test(route)) {
      await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'article');
      expect(nodes).toContainEqual(
        expect.objectContaining({
          '@id': canonical + '#article',
          '@type': 'BlogPosting',
          url: canonical,
          publisher,
          mainEntityOfPage: webpage,
        }),
      );
    }
  }
});

test('serves the content manager without allowing search indexing', async ({ page }) => {
  await page.goto(resolvePreviewPath('/admin/'));

  await expect(page.locator('meta[name="robots"][content="noindex, nofollow"]')).toHaveCount(1);
  await expect(page).toHaveTitle(/Content Manager/u);
  await expect(page.locator('body')).not.toBeEmpty();
});

test('resolves every internal page link', async ({ page, request }) => {
  await page.goto(resolvePreviewPath('/'));

  const pending = [resolvePreviewPath('/')];
  const visited = new Set<string>();

  while (pending.length > 0) {
    const path = pending.shift();
    if (!path || visited.has(path)) continue;

    visited.add(path);
    await page.goto(path);

    const links = await page
      .locator('a[href]')
      .evaluateAll((elements) => elements.map((element) => (element as HTMLAnchorElement).href));

    for (const href of links) {
      const url = new URL(href);
      if (url.origin !== new URL(resolvePreviewUrl('/')).origin) continue;

      const linkedPath = url.pathname;
      const response = await request.get(linkedPath);
      expect(response.status(), `${path} links to ${linkedPath}`).toBeLessThan(400);

      if (!visited.has(linkedPath)) pending.push(linkedPath);
    }
  }
});

test('serves feed, crawler, manifest, and not-found metadata', async ({ request }) => {
  const feed = await request.get(resolvePreviewPath('/rss.xml'));
  expect(feed.ok()).toBe(true);

  const robots = await request.get(resolvePreviewPath('/robots.txt'));
  expect(robots.ok()).toBe(true);
  expect(await robots.text()).toContain(`Sitemap: ${new URL('sitemap-index.xml', configuredSite).href}`);

  const manifest = await request.get(resolvePreviewPath('/site.webmanifest'));
  expect(manifest.ok()).toBe(true);
  expect(manifest.headers()['content-type']).toMatch(/application\/manifest\+json/u);
  const identity = await manifest.json();
  expect(identity.name).toMatch(/\S/u);
  expect(identity).toMatchObject({ short_name: identity.name, start_url: resolvePreviewPath('/') });

  const missing = await request.get(resolvePreviewPath('/does-not-exist/'));
  expect(missing.status()).toBe(404);
});
