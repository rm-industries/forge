import { readFileSync } from 'node:fs';

import { expect, test } from 'vitest';

import { manifestColor, selectableThemes, siteThemes } from './site-theme.ts';

type ThemeBlock = Record<string, string>;

/** Reads each `@plugin 'daisyui/theme'` block's settings and tokens, with any quoting. */
const themeBlocks = (): ThemeBlock[] =>
  [
    ...readFileSync(new URL('../styles/themes.css', import.meta.url), 'utf8').matchAll(
      /@plugin\s+["']daisyui\/theme["']\s*\{([^}]*)\}/gu,
    ),
  ].map(([, body]) =>
    Object.fromEntries(
      [...body!.matchAll(/([\w-]+)\s*:\s*([^;]+);/gu)].map(([, key, value]) => [
        key,
        value!.trim().replace(/^["']|["']$/gu, ''),
      ]),
    ),
  );

const linearToSrgb = (channel: number) =>
  Math.round(
    255 * Math.min(1, Math.max(0, channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055)),
  );

/** Converts the hex or oklch() colors the daisyUI theme generator writes to 8-bit sRGB channels. */
const srgbChannels = (color: string): number[] => {
  const hex = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/iu.exec(color);
  if (hex) return hex.slice(1).map((pair) => Number.parseInt(pair, 16));
  const oklch = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)(?:deg)?\s*\)$/iu.exec(color);
  if (!oklch) throw new Error(`Use a hex or oklch() --color-base-100 value, not ${color}.`);
  const lightness = Number(oklch[1]) / (oklch[2] ? 100 : 1);
  const hue = (Number(oklch[4]) * Math.PI) / 180;
  const [a, b] = [Number(oklch[3]) * Math.cos(hue), Number(oklch[3]) * Math.sin(hue)];
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(linearToSrgb);
};

const toHex = (channels: number[]) => `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;

test('registers exactly the palettes defined in src/styles/themes.css', () => {
  expect(selectableThemes).toEqual(themeBlocks().map((block) => block.name));
  for (const theme of siteThemes) expect(selectableThemes).toContain(theme.name);
});

test('pairs a light default with a dark preference when following the operating system', () => {
  expect([['light'], ['dark'], ['light', 'dark']]).toContainEqual(siteThemes.map((theme) => theme.colorScheme));
  expect(manifestColor).toBe(siteThemes.at(-1)?.browserColor);
});

test('marks the first supported palette as default and only a second one as the dark preference', () => {
  const blocks = themeBlocks();
  expect(blocks.filter((block) => block.default === 'true').map((block) => block.name)).toEqual([siteThemes[0].name]);
  expect(blocks.filter((block) => block.prefersdark === 'true').map((block) => block.name)).toEqual(
    siteThemes.slice(1).map((theme) => theme.name),
  );
});

test.each(siteThemes.map((theme) => [theme.name, theme] as const))(
  'matches the %s color scheme and browser color to its palette',
  (name, theme) => {
    const block = themeBlocks().find((candidate) => candidate.name === name);
    expect(block?.['color-scheme']).toBe(theme.colorScheme);

    const base = srgbChannels(block?.['--color-base-100'] ?? '');
    const browser = srgbChannels(theme.browserColor);
    const distance = Math.max(...base.map((channel, index) => Math.abs(channel - browser[index]!)));
    // On failure, copy the expected hex into this palette's browserColor in src/themes/site-theme.ts.
    expect(theme.browserColor).toBe(distance <= 1 ? theme.browserColor : toHex(base));
  },
);
