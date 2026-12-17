import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { selectableThemes, siteThemes } from '../src/themes/site-theme';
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

/** The rendered page background, text color and `color-scheme` with `data-theme` set on the document. */
const renderedSelection = async (page: Page, theme: string) =>
  page.locator('html').evaluate((element, name) => {
    element.setAttribute('data-theme', name);
    const style = getComputedStyle(element);
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const paint = (color: string) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    return { background: paint(style.backgroundColor), text: paint(style.color), colorScheme: style.colorScheme };
  }, theme);

/** WCAG relative luminance of 8-bit sRGB channels. */
const luminance = (channels: number[]) => {
  const [red, green, blue] = channels.map((channel) => {
    const value = channel / 255;
    return value <= 0.039_28 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
};

test.describe('explicit theme selection', () => {
  test.use({ javaScriptEnabled: false });

  for (const preference of preferences) {
    test(`renders each registered data-theme as its own palette under a ${preference} preference`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: preference });
      await page.goto(resolvePreviewPath('/'));

      const backgrounds = new Set<string>();
      for (const theme of selectableThemes) {
        const { background, text, colorScheme } = await renderedSelection(page, theme);
        backgrounds.add(background.join(','));
        // A dark palette draws light text on a dark background, and a light palette the reverse.
        expect(['light', 'dark']).toContain(colorScheme);
        expect(luminance(background) < luminance(text)).toBe(colorScheme === 'dark');
        const supported = siteThemes.find((siteTheme) => siteTheme.name === theme);
        if (supported) {
          expect(colorScheme).toBe(supported.colorScheme);
          expect(await backgroundDistance(page, supported.browserColor)).toBeLessThanOrEqual(1);
        }
      }
      // Every selection changes the rendered palette.
      expect(backgrounds.size).toBe(selectableThemes.length);
    });
  }
});

test('presents a visible keyboard focus indicator', async ({ browserName, page }) => {
  await page.goto(resolvePreviewPath('/'));
  await page.keyboard.press(browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab');

  await expect(page.locator('a').first()).toBeFocused();
  await expect(page.locator('a').first()).not.toHaveCSS('outline-style', 'none');
});
