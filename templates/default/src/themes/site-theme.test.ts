import { readFileSync } from 'node:fs';

import { flavors } from '@catppuccin/palette';
import type { FlavorName } from '@catppuccin/palette';
import { expect, test } from 'vitest';

import {
  catppuccinTheme,
  getCatppuccinDaisyOptions,
  manifestColor,
  selectableThemes,
  siteThemes,
} from './site-theme.ts';

const flavorNames = Object.keys(flavors) as FlavorName[];

test('derives each supported scheme and browser color from its Catppuccin flavor', () => {
  for (const theme of siteThemes) {
    const flavor = flavors[theme.name as FlavorName];
    expect(flavor).toBeDefined();
    expect(theme.colorScheme).toBe(flavor.dark ? 'dark' : 'light');
    expect(theme.browserColor).toBe(flavor.colors.base.hex);
  }
});

test('describes every Catppuccin flavor, light and dark, so another can become a supported theme', () => {
  const themes = flavorNames.map((flavor) => catppuccinTheme(flavor));
  for (const theme of themes) {
    const flavor = flavors[theme.name as FlavorName];
    expect(theme.colorScheme).toBe(flavor.dark ? 'dark' : 'light');
    expect(theme.browserColor).toBe(flavor.colors.base.hex);
  }
  expect(new Set(themes.map((theme) => theme.colorScheme))).toEqual(new Set(['light', 'dark']));
});

test('pairs a light default with a dark preference when following the operating system', () => {
  expect([['light'], ['dark'], ['light', 'dark']]).toContainEqual(siteThemes.map((theme) => theme.colorScheme));
  expect(manifestColor).toBe(siteThemes.at(-1)?.browserColor);
});

test('marks the first supported theme as default and only a second one as the dark preference', () => {
  const defaults = flavorNames.filter((flavor) => getCatppuccinDaisyOptions(flavor).default);
  const preferredDark = flavorNames.filter((flavor) => getCatppuccinDaisyOptions(flavor).prefersdark);

  expect(defaults).toEqual([siteThemes[0].name]);
  expect(preferredDark).toEqual(siteThemes.slice(1).map((theme) => theme.name));
});

test('registers exactly the selectable flavors, including every supported theme', () => {
  const css = readFileSync(new URL('../styles/global.css', import.meta.url), 'utf8');
  const registered = [...css.matchAll(/@plugin '\.\.\/themes\/catppuccinTheme\.(\w+)\.ts';/gu)].map(
    (match) => match[1],
  );

  expect(registered).toEqual(selectableThemes);
  for (const theme of siteThemes) expect(selectableThemes).toContain(theme.name);
});
