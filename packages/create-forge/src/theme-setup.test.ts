import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, beforeAll, describe, expect, test } from 'vitest';

import { copyMinimalTemplate } from '../scripts/copy-minimal-template.ts';
import { applyThemeSetup, editProjectFile, resolveThemeSetup, themeExclusions } from './theme-setup';

const defaults = fileURLToPath(new URL('../../../templates/default', import.meta.url));
const ignored = new Set([
  '.astro',
  '.lighthouseci',
  'coverage',
  'dist',
  'node_modules',
  'playwright-report',
  'test-results',
]);
let fixture: string;
const starters: Record<'default' | 'minimal', string> = { default: '', minimal: '' };

const snapshot = async (root: string) => {
  const files = new Map<string, string>();
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) {
      const path = join(entry.parentPath, entry.name);
      files.set(path.slice(root.length), await readFile(path, 'utf8'));
    }
  }
  return files;
};

beforeAll(async () => {
  fixture = await mkdtemp(join(tmpdir(), 'forge-theme-setup-test-'));
  starters.default = join(fixture, 'default');
  starters.minimal = join(fixture, 'minimal');
  await cp(defaults, starters.default, { recursive: true, filter: (path) => !ignored.has(basename(path)) });
  await copyMinimalTemplate(starters.default, starters.minimal);
});

afterAll(async () => {
  await rm(fixture, { recursive: true, force: true });
});

describe('theme setup resolution', () => {
  test('defaults each omitted choice independently to the Catppuccin system setup', () => {
    expect(resolveThemeSetup({})).toEqual({ theme: 'catppuccin', colorScheme: 'system' });
    expect(resolveThemeSetup({ theme: 'custom' })).toEqual({ theme: 'custom', colorScheme: 'system' });
    expect(resolveThemeSetup({ colorScheme: 'dark' })).toEqual({ theme: 'catppuccin', colorScheme: 'dark' });
  });
});

describe.each(['default', 'minimal'] as const)('Catppuccin system setup for the %s starter', (starter) => {
  test('keeps every packaged file and leaves the project unchanged', async () => {
    const setup = resolveThemeSetup({});
    const before = await snapshot(starters[starter]);

    expect(themeExclusions(setup)).toEqual([]);
    await applyThemeSetup(starters[starter], setup);

    expect(await snapshot(starters[starter])).toEqual(before);
  });
});

describe('unfinished presets', () => {
  test.each([
    { theme: 'custom', colorScheme: 'light' },
    { theme: 'custom', colorScheme: 'dark' },
    { theme: 'catppuccin', colorScheme: 'light' },
    { theme: 'catppuccin', colorScheme: 'dark' },
  ] as const)('rejects %j before any file is copied', (setup) => {
    expect(() => themeExclusions(setup)).toThrow('is not yet supported');
  });
});

describe('project file edits', () => {
  test('replaces each fragment in order', async () => {
    const path = join(fixture, 'edit.md');
    await writeFile(path, 'one two three\n');

    await editProjectFile(fixture, 'edit.md', [['one', 'uno'], [/t(wo)/u, 'dos'], [' three']]);

    expect(await readFile(path, 'utf8')).toBe('uno dos\n');
  });

  test('fails loudly and writes nothing when a fragment is missing', async () => {
    const path = join(fixture, 'edit-missing.md');
    await writeFile(path, 'one two\n');

    await expect(
      editProjectFile(fixture, 'edit-missing.md', [
        ['one', 'uno'],
        ['four', '4'],
      ]),
    ).rejects.toThrow('Theme setup cannot customize edit-missing.md: four');
    expect(await readFile(path, 'utf8')).toBe('one two\n');
  });
});
