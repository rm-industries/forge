import { expect, test as base } from '@playwright/test';

import { createSmokeClient } from '../support/smoke';

const test = base.extend<{ assetOk: (url: string) => Promise<boolean> }>({
  assetOk: async ({ page, playwright, request, baseURL }, use) => {
    expect(process.env.DEPLOYMENT_URL).toMatch(/^https:\/\//u);
    if (!process.env.FORGE_SMOKE_HEADERS) {
      await use(async (url) => (await request.get(url)).ok());
      return;
    }
    const origin = new URL(baseURL!).origin;
    const client = await createSmokeClient(playwright.request, baseURL!);
    try {
      // Keep credentials out of the browser, even on redirects to a different host.
      await page.route(
        (url) => url.origin === origin,
        async (route) => {
          try {
            await route.fulfill({ response: await client.fetch(route.request()) });
          } catch {
            await route.abort();
          }
        },
      );
      await use(async (url) => (await (new URL(url).origin === origin ? client.fetch(url) : request.get(url))).ok());
    } finally {
      await page.unrouteAll({ behavior: 'wait' });
      await client.dispose();
    }
  },
});

test('serves the deployed site, its assets, and a mobile-safe layout', async ({ page, assetOk }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const response = await page.goto('');

  expect(response?.ok()).toBe(true);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  const assetUrls = await page
    .locator('link[rel="stylesheet"][href], script[src]')
    .evaluateAll((elements) =>
      elements.map((element) =>
        element instanceof HTMLLinkElement ? element.href : (element as HTMLScriptElement).src,
      ),
    );
  expect(assetUrls.length).toBeGreaterThan(0);
  for (const assetUrl of assetUrls) expect(await assetOk(assetUrl)).toBe(true);

  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(hasHorizontalOverflow).toBe(false);
});
