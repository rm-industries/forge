// Custom-preset checks for scripts/test-generated-themes.ts, run after a generated site's own specs pass.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { ThemeSiteContext } from '../test-generated-themes.ts';

/** A daisyUI theme generator CSS export (double quotes, bare hues) renamed to the default palette. */
const generatedPalette = `@plugin "daisyui/theme" {
  name: "neutral-light";
  default: true;
  prefersdark: false;
  color-scheme: "light";
  --color-base-100: oklch(97% 0.014 254.604);
  --color-base-200: oklch(93% 0.032 255.585);
  --color-base-300: oklch(88% 0.059 254.128);
  --color-base-content: oklch(28% 0.091 267.935);
  --color-primary: oklch(51% 0.262 276.966);
  --color-primary-content: oklch(96% 0.018 272.314);
  --color-secondary: oklch(52% 0.105 223.128);
  --color-secondary-content: oklch(98% 0.019 200.873);
  --color-accent: oklch(50% 0.118 165.612);
  --color-accent-content: oklch(97% 0.021 166.113);
  --color-neutral: oklch(27% 0.041 260.031);
  --color-neutral-content: oklch(98% 0.003 247.858);
  --color-info: oklch(48% 0.12 236);
  --color-info-content: oklch(97% 0.013 236.62);
  --color-success: oklch(50% 0.12 149.579);
  --color-success-content: oklch(98% 0.018 155.826);
  --color-warning: oklch(82% 0.15 80);
  --color-warning-content: oklch(27% 0.05 60);
  --color-error: oklch(50% 0.2 27.325);
  --color-error-content: oklch(97% 0.013 17.38);
  --radius-selector: 1rem;
  --radius-field: 0.5rem;
  --radius-box: 1rem;
  --size-selector: 0.25rem;
  --size-field: 0.25rem;
  --border: 1px;
  --depth: 1;
  --noise: 0;
}
`;

/** sRGB equivalents of the pasted base-100 and primary, and the untouched dark palette's base-100. */
const pastedBase = '#eff6ff';
const pastedPrimary = '#4f39f6';
const darkBase = '#16181c';

const replacementSpec = `import { expect, test } from '@playwright/test';

import { resolvePreviewPath } from './support/site';

test.use({ javaScriptEnabled: false });

for (const [preference, base, primary] of [
  ['light', '${pastedBase}', '${pastedPrimary}'],
  ['dark', '${darkBase}', undefined],
] as const) {
  test(\`renders the \${preference} palette from src/styles/themes.css\`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: preference });
    await page.goto(resolvePreviewPath('/'));
    const distance = (token: string, expected: string) =>
      page.locator('html').evaluate(
        (element, [name, hex]) => {
          const probe = element.appendChild(document.createElement('div'));
          probe.style.backgroundColor = \`var(\${name})\`;
          const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
          const paint = (color: string) => {
            context.clearRect(0, 0, 1, 1);
            context.fillStyle = color;
            context.fillRect(0, 0, 1, 1);
            return [...context.getImageData(0, 0, 1, 1).data];
          };
          const actual = paint(getComputedStyle(probe).backgroundColor);
          probe.remove();
          return Math.max(...paint(hex).map((channel, index) => Math.abs(channel - actual[index]!)));
        },
        [token, expected] as const,
      );

    expect(await distance('--color-base-100', base)).toBeLessThanOrEqual(1);
    if (primary) expect(await distance('--color-primary', primary)).toBeLessThanOrEqual(1);
  });
}
`;

/**
 * Follows the generated theme guide: paste generator CSS over the default palette and rebuild, with no Forge
 * rerun and no TypeScript edit, then confirm the rendered semantic colors changed. The settings test then names
 * the browser color to update; after that documented edit the site's own checks pass again.
 */
export const verifyCustomPaletteReplacement = (site: string, { expectPass, siteScript }: ThemeSiteContext) => {
  expectPass(siteScript(site, 'quality:static'), 'custom quality:static');
  expectPass(siteScript(site, 'test:coverage'), 'custom test:coverage');

  const themesPath = join(site, 'src/styles/themes.css');
  const themes = readFileSync(themesPath, 'utf8');
  const replaced = themes.replace(
    /@plugin 'daisyui\/theme' \{\n  name: 'neutral-light';[\s\S]*?\n\}\n/u,
    generatedPalette,
  );
  assert.notEqual(replaced, themes, 'src/styles/themes.css no longer has the neutral-light block');
  writeFileSync(themesPath, replaced);
  expectPass(siteScript(site, 'lint:css'), 'pasted palette lint:css');
  expectPass(siteScript(site, 'format:fix'), 'pasted palette format:fix');
  expectPass(siteScript(site, 'build'), 'pasted palette build');

  writeFileSync(join(site, 'tests/palette-replacement.spec.ts'), replacementSpec);
  expectPass(
    siteScript(site, 'test:e2e:prebuilt', ['--project=chromium', 'tests/palette-replacement.spec.ts']),
    'pasted palette rendering',
  );

  const stale = siteScript(site, 'test:unit');
  assert.notEqual(stale.status, 0, 'the settings test must report the stale browser color');
  assert.match(stale.output, new RegExp(pastedBase, 'u'), 'the settings test must name the new browser color');

  const settingsPath = join(site, 'src/themes/site-theme.ts');
  const settings = readFileSync(settingsPath, 'utf8');
  const updated = settings.replace("browserColor: '#f9fafb'", `browserColor: '${pastedBase}'`);
  assert.notEqual(updated, settings, 'src/themes/site-theme.ts no longer has the neutral-light browser color');
  writeFileSync(settingsPath, updated);
  expectPass(siteScript(site, 'test:unit'), 'updated browser color test:unit');
  expectPass(siteScript(site, 'build'), 'updated browser color build');
  expectPass(
    siteScript(site, 'test:e2e:prebuilt', ['--project=chromium', 'tests/theme.spec.ts']),
    'updated theme spec',
  );
};
