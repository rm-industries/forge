import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { siteThemes } from '../src/themes/site-theme';
import type { SiteTheme } from '../src/themes/site-theme';
import { resolvePreviewPath } from './support/site';

const preferences = ['light', 'dark'] as const;
const followsSystem = siteThemes.length > 1;

/** The palette a visitor sees for an OS preference: the matching scheme, or the one fixed palette. */
const expectedTheme = (preference: (typeof preferences)[number]): SiteTheme =>
  siteThemes.find((theme) => followsSystem && theme.colorScheme === preference) ?? siteThemes[0];

/** Paints both colors on a canvas so any CSS color syntax compares as rendered sRGB channels. */
const backgroundDistance = async (page: Page, expected: string) =>
  page.locator('html').evaluate((element, hex) => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const paint = (color: string) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data];
    };
    const actual = paint(getComputedStyle(element).backgroundColor);
    return Math.max(...paint(hex).map((channel, index) => Math.abs(channel - actual[index]!)));
  }, expected);

const expectPalette = async (page: Page, theme: SiteTheme) => {
  await expect.poll(() => backgroundDistance(page, theme.browserColor)).toBeLessThanOrEqual(1);
  await expect(page.locator('html')).toHaveCSS('color-scheme', theme.colorScheme);
};

const browserMetadata = async (page: Page) =>
  page.evaluate(() => ({
    themeColors: [...document.querySelectorAll('meta[name="theme-color"]')].map((meta) => ({
      content: meta.getAttribute('content'),
      media: meta.getAttribute('media'),
    })),
    colorScheme: document.querySelector('meta[name="color-scheme"]')?.getAttribute('content'),
  }));

const expectedMetadata = {
  themeColors: siteThemes.map((theme) => ({
    content: theme.browserColor,
    media: followsSystem ? `(prefers-color-scheme: ${theme.colorScheme})` : null,
  })),
  colorScheme: siteThemes.map((theme) => theme.colorScheme).join(' '),
};

const describePalettes = () => {
  for (const preference of preferences) {
    test(`shows the supported palette for an operating-system ${preference} preference`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: preference });
      await page.goto(resolvePreviewPath('/'));

      await expectPalette(page, expectedTheme(preference));
      expect(await browserMetadata(page)).toEqual(expectedMetadata);
    });
  }

  test('follows a live operating-system preference change without reloading', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(resolvePreviewPath('/'));
    await expectPalette(page, expectedTheme('light'));

    await page.emulateMedia({ colorScheme: 'dark' });
    await expectPalette(page, expectedTheme('dark'));
  });
};

describePalettes();

test.describe('with JavaScript disabled', () => {
  test.use({ javaScriptEnabled: false });
  describePalettes();
});

test('presents a visible keyboard focus indicator', async ({ browserName, page }) => {
  await page.goto(resolvePreviewPath('/'));
  await page.keyboard.press(browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab');

  await expect(page.locator('a').first()).toBeFocused();
  await expect(page.locator('a').first()).not.toHaveCSS('outline-style', 'none');
});
