import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { resolvePreviewPath } from './support/site';

const publicRoutes = [
  { name: 'home', path: '/' },
  { name: 'get started', path: '/docs/getting-started/' },
  { name: 'packages', path: '/packages/' },
  { name: 'documentation', path: '/docs/' },
  { name: 'project', path: '/project/' },
  { name: 'not found', path: '/does-not-exist/' },
  ...[
    'configuration',
    'content-and-cms',
    'structured-data',
    'themes-and-accessibility',
    'deployment',
    'ci-providers',
    'quality-and-troubleshooting',
    'upgrades',
    'support-policy',
    'browser-formatter-adoption',
    'create-forge',
    'content-model',
    'browser-oxfmt',
    'markdownlint-frontmatter',
  ].map((id) => ({ name: id, path: `/docs/${id}/` })),
] as const;

const analyzePage = async (page: Page) => {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();

  return results.violations.filter(({ impact }) => impact === 'serious' || impact === 'critical');
};

for (const colorScheme of ['light', 'dark'] as const) {
  for (const route of publicRoutes) {
    test(`${route.name} has no serious or critical violations in ${colorScheme} mode`, async ({ page }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(resolvePreviewPath(route.path));

      expect(await analyzePage(page)).toEqual([]);
    });
  }
}

for (const theme of ['frappe', 'macchiato'] as const) {
  test(`home has no serious or critical violations in ${theme} theme`, async ({ page }) => {
    await page.goto(resolvePreviewPath('/'));
    await page.locator('html').evaluate(async (element, value) => {
      element.setAttribute('data-theme', value);
      // Scan the final theme rather than a button's intermediate transition colors.
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      await Promise.all(document.getAnimations().map((animation) => animation.finished));
    }, theme);

    expect(await analyzePage(page)).toEqual([]);
  });
}

for (const route of publicRoutes) {
  test(`${route.name} exposes one main landmark and one level-one heading`, async ({ page }) => {
    await page.goto(resolvePreviewPath(route.path));

    await expect(page.getByRole('banner')).toHaveCount(1);
    await expect(page.getByRole('main')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByRole('contentinfo')).toHaveCount(1);
  });
}

test('identifies the current primary navigation item', async ({ page }) => {
  await page.goto(resolvePreviewPath('/'));

  await expect(page.getByRole('navigation', { name: 'Primary navigation' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('aria-current', 'page');
});

test('moves keyboard users directly to the main content', async ({ browserName, page }) => {
  await page.goto(resolvePreviewPath('/'));
  await page.keyboard.press(browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab');

  const skipLink = page.getByRole('link', { name: 'Skip to content' });
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toBeVisible();

  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main-content$/u);
  await expect(page.getByRole('main')).toBeFocused();
});

test('keeps navigation available without horizontal overflow on small screens', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(resolvePreviewPath('/'));

  await page.locator('summary').click();
  await expect(page.getByRole('navigation', { name: 'Mobile navigation' })).toBeVisible();
  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );

  expect(hasHorizontalOverflow).toBe(false);
});

test('honors reduced-motion preferences', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(resolvePreviewPath('/'));

  const motionStyles = await page.getByRole('link', { name: 'Create a site' }).evaluate((element) => {
    const styles = getComputedStyle(element);

    return {
      animationDuration: styles.animationDuration,
      scrollBehavior: getComputedStyle(document.documentElement).scrollBehavior,
      transitionDuration: styles.transitionDuration,
    };
  });

  expect(motionStyles.scrollBehavior).toBe('auto');
  expect(Number.parseFloat(motionStyles.animationDuration)).toBeLessThanOrEqual(0.001);
  expect(Number.parseFloat(motionStyles.transitionDuration)).toBeLessThanOrEqual(0.001);
});
