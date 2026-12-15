import { access, cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { copyMinimalTemplate } from '../../scripts/copy-minimal-template.ts';
import { applyThemeSetup, themeExclusions } from '../theme-setup';
import { catppuccinDocs } from './catppuccin-docs.ts';

const defaults = fileURLToPath(new URL('../../../../templates/default', import.meta.url));
const ignored = new Set([
  'package-lock.json',
  '.astro',
  '.lighthouseci',
  'coverage',
  'dist',
  'node_modules',
  'playwright-report',
  'test-results',
]);
const starters = ['default', 'minimal'] as const;
let fixture: string;
const pristine: Record<(typeof starters)[number], string> = { default: '', minimal: '' };

beforeAll(async () => {
  fixture = await mkdtemp(join(tmpdir(), 'forge-catppuccin-setup-test-'));
  pristine.default = join(fixture, 'default');
  pristine.minimal = join(fixture, 'minimal');
  await cp(defaults, pristine.default, { recursive: true, filter: (path) => !ignored.has(basename(path)) });
  await copyMinimalTemplate(pristine.default, pristine.minimal);
});

afterAll(async () => {
  await rm(fixture, { recursive: true, force: true });
});

const read = (root: string, path: string) => readFile(join(root, path), 'utf8');

/** Copies a packaged starter without the excluded files, as materialization does. */
const generate = async (starter: (typeof starters)[number], colorScheme: 'light' | 'dark') => {
  const setup = { theme: 'catppuccin', colorScheme } as const;
  const excluded = new Set(themeExclusions(setup).map((path) => join(pristine[starter], path)));
  const project = await mkdtemp(join(fixture, `${starter}-${colorScheme}-`));
  await cp(pristine[starter], project, { recursive: true, filter: (path) => !excluded.has(path) });
  await applyThemeSetup(project, setup);
  return project;
};

/** Source and configuration text; Markdown may explain how to add the other flavor back. */
const projectText = async (root: string) => {
  const files = await readdir(root, { recursive: true, withFileTypes: true });
  const contents = await Promise.all(
    files
      .filter((entry) => entry.isFile() && !entry.name.endsWith('.md'))
      .map(async (entry) => {
        const path = join(entry.parentPath, entry.name);
        return `${relative(root, path)}\n${await readFile(path, 'utf8')}`;
      }),
  );
  return contents.join('\n');
};

describe('Catppuccin documentation anchors', () => {
  test.each(starters)('the %s starter ships the system text that fixed setups replace', async (starter) => {
    const docs = catppuccinDocs('system');
    expect(await read(pristine[starter], 'docs/guides/themes-and-accessibility.md')).toContain(docs.guide);
    expect(await read(pristine[starter], 'AGENTS.md')).toContain(docs.agents);
    expect(await read(pristine[starter], 'docs/accessibility-checklist.md')).toContain(docs.checklist);
  });

  test('the default starter README describes the system setup', async () => {
    const docs = catppuccinDocs('system');
    const readme = await read(pristine.default, 'README.md');
    expect(readme).toContain(docs.readme);
    expect(readme).toContain(docs.layoutNote);
  });
});

const fixedSetups = [
  {
    colorScheme: 'light',
    flavor: 'latte',
    removed: ['frappe', 'macchiato', 'mocha'],
    absent: /mocha|frappe|macchiato/iu,
    phrases: ['uses the Catppuccin Latte theme in every operating-system color', 'light-only'],
  },
  {
    colorScheme: 'dark',
    flavor: 'mocha',
    removed: ['latte', 'frappe', 'macchiato'],
    absent: /latte|frappe|macchiato/iu,
    phrases: ['uses the Catppuccin Mocha theme in every operating-system color', 'dark-only'],
  },
] as const;

describe.each(starters)('Catppuccin fixed setups for the %s starter', (starter) => {
  describe.each(fixedSetups)('$colorScheme only', ({ colorScheme, flavor, removed, absent, phrases }) => {
    let project: string;
    beforeAll(async () => {
      project = await generate(starter, colorScheme);
    });

    test('ships and registers only the selected flavor', async () => {
      expect(themeExclusions({ theme: 'catppuccin', colorScheme })).toEqual(
        removed.map((name) => `src/themes/catppuccinTheme.${name}.ts`),
      );
      const css = await read(project, 'src/styles/global.css');
      expect(
        [...css.matchAll(/@plugin '\.\.\/themes\/(catppuccinTheme\.\w+)\.ts';/gu)].map(([, file]) => file),
      ).toEqual([`catppuccinTheme.${flavor}`]);
      await expect(access(join(project, `src/themes/catppuccinTheme.${flavor}.ts`))).resolves.toBeUndefined();
    });

    test('lists the flavor as the only supported and selectable theme', async () => {
      const settings = await read(project, 'src/themes/site-theme.ts');
      expect(settings).toContain(`= [catppuccinTheme('${flavor}')];`);
      expect(settings).toContain(`export const selectableThemes: readonly string[] = ['${flavor}'];`);
    });

    test('tailors the documentation and leaves no other flavor in code or configuration', async () => {
      const guide = await read(project, 'docs/guides/themes-and-accessibility.md');
      for (const phrase of phrases) expect(guide).toContain(phrase);
      expect(await read(project, 'AGENTS.md')).toContain(catppuccinDocs(colorScheme).agents);
      expect(await read(project, 'docs/accessibility-checklist.md')).toContain(catppuccinDocs(colorScheme).checklist);
      expect(await projectText(project)).not.toMatch(absent);
    });

    test('keeps tailored Markdown within the line-length limit', () => {
      const text = Object.values(catppuccinDocs(colorScheme)).join('\n');
      expect(text.split('\n').filter((line) => line.length > 120)).toEqual([]);
    });

    test.runIf(starter === 'default')('tailors the README theme sections', async () => {
      const readme = await read(project, 'README.md');
      expect(readme).toContain(catppuccinDocs(colorScheme).readme);
      expect(readme).toContain(catppuccinDocs(colorScheme).layoutNote);
    });
  });
});
