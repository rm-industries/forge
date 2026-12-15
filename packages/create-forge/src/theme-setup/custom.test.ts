// cspell:ignore frapp
import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { copyMinimalTemplate } from '../../scripts/copy-minimal-template.ts';
import { applyThemeSetup, resolveThemeSetup, themeExclusions } from '../theme-setup';
import { customDocs } from './custom-docs.ts';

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
      'shared primitive.\n\n## Check theme changes',
    ])
      expect(guide).toContain(phrase);
    expect(await read(starter, 'AGENTS.md')).toContain('[src/styles/themes.css](src/styles/themes.css)');
    expect(await read(starter, 'docs/accessibility-checklist.md')).toContain('in both the light and dark palettes.');
  });
});

test('describes the custom palettes in the default starter README', async () => {
  const readme = await read('default', 'README.md');
  expect(readme).toContain('[daisyUI theme generator](https://daisyui.com/theme-generator/)');
  expect(readme).toContain('either documented `data-theme` value');
});

/** Copies a packaged starter without the excluded files, as materialization does, then applies the setup. */
const generate = async (starter: 'default' | 'minimal', colorScheme: 'light' | 'dark') => {
  const setup = resolveThemeSetup({ theme: 'custom', colorScheme });
  const source = join(fixture, starter === 'default' ? 'packaged' : 'packaged-minimal');
  const excluded = new Set(themeExclusions(setup).map((path) => join(source, path)));
  const project = await mkdtemp(join(fixture, `${starter}-${colorScheme}-`));
  await cp(source, project, { recursive: true, filter: (path) => !excluded.has(path) });
  await applyThemeSetup(project, setup);
  return project;
};

const fixedSetups = [
  { colorScheme: 'light', kept: 'neutral-light', removed: 'neutral-dark', browserColor: '#f9fafb' },
  { colorScheme: 'dark', kept: 'neutral-dark', removed: 'neutral-light', browserColor: '#16181c' },
] as const;

describe.each(['default', 'minimal'] as const)('custom fixed setups for the %s starter', (starter) => {
  describe.each(fixedSetups)('$colorScheme only', ({ colorScheme, kept, removed, browserColor }) => {
    let project: string;
    beforeAll(async () => {
      project = await generate(starter, colorScheme);
    });
    const text = (path: string) => readFile(join(project, path), 'utf8');

    test('ships only the selected palette as the default with no dark preference', async () => {
      const css = await text('src/styles/themes.css');
      expect([...css.matchAll(/name: '([\w-]+)';/gu)].map(([, name]) => name)).toEqual([kept]);
      expect(css).toContain(
        `name: '${kept}';\n  default: true;\n  prefersdark: false;\n  color-scheme: ${colorScheme};`,
      );
      expect(css).not.toContain(removed);
      expect(await text('src/styles/global.css')).toContain("@import './print.css';\n@import './themes.css';\n");
    });

    test('lists the palette as the only supported theme', async () => {
      const settings = await text('src/themes/site-theme.ts');
      expect(settings).toContain(`{ name: '${kept}', colorScheme: '${colorScheme}', browserColor: '${browserColor}' }`);
      expect(settings).not.toContain(removed);
    });

    test('omits every Catppuccin file, dependency, and word', async () => {
      const files = await readdir(project, { recursive: true, withFileTypes: true });
      const offending: string[] = [];
      for (const entry of files.filter((file) => file.isFile())) {
        const path = join(entry.parentPath, entry.name);
        if (catppuccin.test(`${path.slice(project.length)}\n${await readFile(path, 'utf8')}`))
          offending.push(path.slice(project.length));
      }
      expect(offending).toEqual([]);
    });

    test('tailors the guide, agent instructions, and checklist to the fixed scheme', async () => {
      const guide = await text('docs/guides/themes-and-accessibility.md');
      for (const phrase of [
        '## Choose a theme',
        '## Change colors or add a theme',
        `The site is ${colorScheme}-only`,
        '[daisyUI theme generator](https://daisyui.com/theme-generator/)',
        '`browserColor`',
        'To follow the operating-system preference',
        'shared primitive.\n\n## Check theme changes',
      ])
        expect(guide).toContain(phrase);
      expect(await text('AGENTS.md')).toContain(`The site is ${colorScheme}-only`);
      expect(await text('docs/accessibility-checklist.md')).toContain(`in the ${colorScheme}-only palette.`);
    });

    test.runIf(starter === 'default')('tailors the README theme sections', async () => {
      const readme = await text('README.md');
      expect(readme).toContain(`The site is ${colorScheme}-only`);
      expect(readme).toContain(`uses one ${colorScheme} palette in every operating-system preference`);
    });
  });
});

test.each(['system', 'light', 'dark'] as const)('keeps the %s Markdown within the line-length limit', (colorScheme) => {
  const text = Object.values(customDocs(colorScheme)).join('\n');
  expect(text.split('\n').filter((line) => line.length > 120)).toEqual([]);
});
