// cspell:ignore frapp
import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { copyMinimalTemplate } from '../../scripts/copy-minimal-template.ts';
import { applyThemeSetup, resolveThemeSetup, themeExclusions } from '../theme-setup';

const defaults = fileURLToPath(new URL('../../../../templates/default', import.meta.url));
const palettes = fileURLToPath(new URL('../../theme-presets/custom/src/styles/themes.css', import.meta.url));
const ignored = new Set([
  '.astro',
  '.lighthouseci',
  'coverage',
  'dist',
  'node_modules',
  'package-lock.json',
  'playwright-report',
  'test-results',
]);
const catppuccin = /catppuccin|latte|mocha|frapp|macchiato/iu;
let fixture: string;
const starters: Record<'default' | 'minimal', string> = { default: '', minimal: '' };

beforeAll(async () => {
  fixture = await mkdtemp(join(tmpdir(), 'forge-custom-theme-test-'));
  const packaged = join(fixture, 'packaged');
  await cp(defaults, packaged, { recursive: true, filter: (path) => !ignored.has(basename(path)) });
  await copyMinimalTemplate(packaged, join(fixture, 'packaged-minimal'));
  const setup = resolveThemeSetup({ theme: 'custom' });
  const excluded = new Set(themeExclusions(setup));
  for (const [starter, source] of [
    ['default', packaged],
    ['minimal', join(fixture, 'packaged-minimal')],
  ] as const) {
    starters[starter] = join(fixture, starter);
    // Materialization filters exclusions before copying; mirror that here.
    await cp(source, starters[starter], {
      recursive: true,
      filter: (path) =>
        !excluded.has(
          path
            .slice(source.length + 1)
            .split('\\')
            .join('/'),
        ),
    });
    await applyThemeSetup(starters[starter], setup);
  }
});

afterAll(async () => {
  await rm(fixture, { recursive: true, force: true });
});

const read = (starter: 'default' | 'minimal', path: string) => readFile(join(starters[starter], path), 'utf8');

describe.each(['default', 'minimal'] as const)('custom system setup for the %s starter', (starter) => {
  test('ships the two neutral palettes as one editable daisyUI CSS file imported by the global styles', async () => {
    const css = await read(starter, 'src/styles/themes.css');
    expect(css).toBe(await readFile(palettes, 'utf8'));
    expect(css).toContain("name: 'neutral-light';\n  default: true;\n  prefersdark: false;\n  color-scheme: light;");
    expect(css).toContain("name: 'neutral-dark';\n  default: false;\n  prefersdark: true;\n  color-scheme: dark;");

    const global = await read(starter, 'src/styles/global.css');
    expect(global).toContain("@import './print.css';\n@import './themes.css';\n");
    expect(global).toContain("@plugin 'daisyui' {\n  themes: false;\n}");
    expect(global).not.toContain('\n\n\n');
  });

  test('records the browser colors of both palettes in the settings source', async () => {
    const settings = await read(starter, 'src/themes/site-theme.ts');
    expect(settings).toContain("{ name: 'neutral-light', colorScheme: 'light', browserColor: '#f9fafb' }");
    expect(settings).toContain("{ name: 'neutral-dark', colorScheme: 'dark', browserColor: '#16181c' }");
  });

  test('omits every Catppuccin file, dependency, registration, test, and word', async () => {
    const files = await readdir(starters[starter], { recursive: true, withFileTypes: true });
    const offending: string[] = [];
    for (const entry of files.filter((file) => file.isFile())) {
      const path = join(entry.parentPath, entry.name);
      if (catppuccin.test(`${path.slice(starters[starter].length)}\n${await readFile(path, 'utf8')}`))
        offending.push(path.slice(starters[starter].length));
    }
    expect(offending).toEqual([]);

    const manifest = JSON.parse(await read(starter, 'package.json')) as { devDependencies: Record<string, string> };
    expect(Object.keys(manifest.devDependencies)).toEqual(expect.arrayContaining(['daisyui', 'tailwindcss']));
    expect(await read(starter, 'cspell.config.ts')).toContain("'oklch',");
  });

  test('explains palette replacement, browser metadata, and accessibility checks', async () => {
    const guide = await read(starter, 'docs/guides/themes-and-accessibility.md');
    for (const phrase of [
      '## Choose a theme',
      '## Change colors or add a theme',
      '[daisyUI theme generator](https://daisyui.com/theme-generator/)',
      '`src/styles/themes.css`',
      '`browserColor`',
      'npm run test:a11y',
    ])
      expect(guide).toContain(phrase);
    expect(await read(starter, 'AGENTS.md')).toContain('[src/styles/themes.css](src/styles/themes.css)');
    expect(await read(starter, 'docs/accessibility-checklist.md')).toContain('in both the light and dark palettes.');
  });
});

test('describes the custom palettes in the default starter README and homepage', async () => {
  expect(await read('default', 'README.md')).toContain(
    '[themes and accessibility guide](docs/guides/themes-and-accessibility.md#change-colors-or-add-a-theme)',
  );
  expect(await read('default', 'src/pages/index.astro')).toContain('Start with editable light and dark palettes,');
});

test.each(['light', 'dark'] as const)('still rejects the custom %s color scheme', (colorScheme) => {
  expect(() => themeExclusions({ theme: 'custom', colorScheme })).toThrow('is not yet supported');
});
