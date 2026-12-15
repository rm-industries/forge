// cspell:ignore mytheme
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

const shippedPalettes = readFileSync(
  new URL('../../theme-presets/custom/src/styles/themes.css', import.meta.url),
  'utf8',
);
const shippedBlock = (name: string) => {
  const block = new RegExp(`@plugin 'daisyui/theme' \\{\\n  name: '${name}';[\\s\\S]*?\\n\\}\\n`, 'u').exec(
    shippedPalettes,
  )?.[0];
  assert(block, `theme-presets/custom has no ${name} block`);
  return block;
};

/** One of Forge's accessible neutral palettes as the daisyUI theme generator exports it: default name and flags. */
const generatorExport = (name: string) =>
  shippedBlock(name)
    .replace("@plugin 'daisyui/theme'", '@plugin "daisyui/theme"')
    .replace(
      /name: '[\w-]+';\n {2}default: \w+;\n {2}prefersdark: \w+;\n {2}color-scheme: (\w+);/u,
      'name: "mytheme";\n  default: false;\n  prefersdark: false;\n  color-scheme: "$1";',
    );

const generatorSettings = /name: "mytheme";\n {2}default: false;\n {2}prefersdark: false;\n {2}color-scheme: "\w+";/u;

/** Replaces exactly one occurrence, failing when the generated file no longer has the documented text. */
const editFile = (path: string, edits: Array<[string | RegExp, string]>) => {
  let source = readFileSync(path, 'utf8');
  for (const [fragment, replacement] of edits) {
    const updated = source.replace(fragment, () => replacement);
    assert.notEqual(updated, source, `${path} has no ${fragment}`);
    source = updated;
  }
  writeFileSync(path, source);
};

/** Runs the unit tests, which must name the hex equivalent of the new palette's base-100, then sets it. */
const settleBrowserColor = (site: string, placeholder: string, expected: string, { siteScript }: ThemeSiteContext) => {
  const stale = siteScript(site, 'test:unit');
  assert.notEqual(stale.status, 0, 'the settings test must report the placeholder browser color');
  const reported = /Expected: "(#[\da-f]{6})"/u.exec(stale.output)?.[1];
  assert.equal(reported, expected, `the settings test must name ${expected}:\n${stale.output}`);
  editFile(join(site, 'src/themes/site-theme.ts'), [[`browserColor: '${placeholder}'`, `browserColor: '${reported}'`]]);
};

/** After documented edits, the site's static checks, unit tests, build and shipped browser specs pass again. */
const expectSiteChecks = (site: string, label: string, { expectPass, siteScript }: ThemeSiteContext) => {
  expectPass(siteScript(site, 'quality:static'), `${label} quality:static`);
  expectPass(siteScript(site, 'test:coverage'), `${label} test:coverage`);
  expectPass(siteScript(site, 'build'), `${label} build`);
  expectPass(
    siteScript(site, 'test:e2e:prebuilt', ['--project=chromium', 'tests/theme.spec.ts', 'tests/accessibility.spec.ts']),
    `${label} theme and accessibility specs`,
  );
};

const addition = {
  light: {
    added: 'neutral-dark',
    settings: "`name: 'neutral-dark';`,\n   `default: false;`, `prefersdark: true;`, and `color-scheme: dark;`",
    lines: "name: 'neutral-dark';\n  default: false;\n  prefersdark: true;\n  color-scheme: dark;",
    entry: "{ name: 'neutral-dark', colorScheme: 'dark', browserColor: '#000000' }",
    placeholder: '#000000',
    browserColor: '#16181c',
  },
  dark: {
    added: 'neutral-light',
    settings: "`name: 'neutral-light';`,\n   `default: true;`, `prefersdark: false;`, and `color-scheme: light;`",
    lines: "name: 'neutral-light';\n  default: true;\n  prefersdark: false;\n  color-scheme: light;",
    entry: "{ name: 'neutral-light', colorScheme: 'light', browserColor: '#ffffff' }",
    placeholder: '#ffffff',
    browserColor: '#f9fafb',
  },
} as const;

/**
 * Follows the generated guide's steps to make a light-only or dark-only site follow the operating system: paste a
 * generator export for the other scheme, set its documented settings lines, add the documented settings entry and
 * copy the browser color the unit tests report. No Forge rerun; the site's own theme spec then expects two palettes.
 */
export const verifyCustomSchemeAddition =
  (colorScheme: 'light' | 'dark') => (site: string, context: ThemeSiteContext) => {
    const step = addition[colorScheme];
    expectSiteChecks(site, `custom ${colorScheme}-only`, context);
    const guide = readFileSync(join(site, 'docs/guides/themes-and-accessibility.md'), 'utf8');
    for (const text of [step.settings, step.entry])
      assert(guide.includes(text), `the generated guide no longer documents ${text}`);

    const themesPath = join(site, 'src/styles/themes.css');
    const pasted = generatorExport(step.added).replace(generatorSettings, step.lines);
    if (colorScheme === 'light') writeFileSync(themesPath, `${readFileSync(themesPath, 'utf8')}\n${pasted}`);
    else
      editFile(themesPath, [
        [
          "@plugin 'daisyui/theme' {\n  name: 'neutral-dark';",
          `${pasted}\n@plugin 'daisyui/theme' {\n  name: 'neutral-dark';`,
        ],
        [
          "name: 'neutral-dark';\n  default: true;\n  prefersdark: false;",
          "name: 'neutral-dark';\n  default: false;\n  prefersdark: true;",
        ],
      ]);

    const settingsPath = join(site, 'src/themes/site-theme.ts');
    const kept =
      colorScheme === 'light' ? /\n {2}\{ name: 'neutral-light', [^\n]*/u : /\n {2}\{ name: 'neutral-dark', [^\n]*/u;
    const keptEntry = kept.exec(readFileSync(settingsPath, 'utf8'))?.[0];
    assert(keptEntry, 'src/themes/site-theme.ts no longer lists the generated palette');
    editFile(settingsPath, [
      [keptEntry, colorScheme === 'light' ? `${keptEntry}\n  ${step.entry},` : `\n  ${step.entry},${keptEntry}`],
    ]);
    context.expectPass(context.siteScript(site, 'format:fix'), 'added scheme format:fix');
    settleBrowserColor(site, step.placeholder, step.browserColor, context);
    expectSiteChecks(site, `custom ${colorScheme}-only with an added scheme`, context);
    const built = readFileSync(join(site, 'dist/index.html'), 'utf8');
    assert.match(built, /<meta name="color-scheme" content="light dark">/u);
  };

/**
 * Follows the generated system guide's removal step on a site whose default palette was replaced: delete the
 * neutral-dark block and its settings entry. The site's own checks then expect one light palette.
 */
export const verifyCustomSchemeRemoval = (site: string, context: ThemeSiteContext) => {
  const guide = readFileSync(join(site, 'docs/guides/themes-and-accessibility.md'), 'utf8');
  assert(
    guide.includes('To support only the light color scheme, delete the `neutral-dark` block from'),
    'the generated guide no longer documents removing the dark scheme',
  );
  editFile(join(site, 'src/styles/themes.css'), [[`\n${shippedBlock('neutral-dark')}`, '']]);
  editFile(join(site, 'src/themes/site-theme.ts'), [[/\n {2}\{ name: 'neutral-dark', [^\n]*/u, '']]);
  expectSiteChecks(site, 'custom system without the dark scheme', context);
  const built = readFileSync(join(site, 'dist/index.html'), 'utf8');
  assert.match(built, /<meta name="color-scheme" content="light">/u);
};
