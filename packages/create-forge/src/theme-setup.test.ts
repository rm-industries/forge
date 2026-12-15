import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, test } from 'vitest';

import { editProjectFile, resolveThemeSetup, themeExclusions } from './theme-setup';
import { starters, usePackagedStarters } from './theme-setup/test-projects.ts';

const { packaged, generate } = usePackagedStarters('forge-theme-setup-test');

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

describe('theme setup resolution', () => {
  test('defaults each omitted choice independently to the Catppuccin system setup', () => {
    expect(resolveThemeSetup({})).toEqual({ theme: 'catppuccin', colorScheme: 'system' });
    expect(resolveThemeSetup({ theme: 'custom' })).toEqual({ theme: 'custom', colorScheme: 'system' });
    expect(resolveThemeSetup({ colorScheme: 'dark' })).toEqual({ theme: 'catppuccin', colorScheme: 'dark' });
  });
});

describe.each(starters)('Catppuccin system setup for the %s starter', (starter) => {
  test('keeps every packaged file and leaves the project unchanged', async () => {
    const setup = resolveThemeSetup({});

    expect(themeExclusions(setup)).toEqual([]);
    expect(await snapshot(await generate(starter, setup))).toEqual(await snapshot(packaged[starter]));
  });
});

describe('project file edits', () => {
  test('replaces each fragment in order', async () => {
    const path = join(packaged.default, 'edit.md');
    await writeFile(path, 'one two three\n');

    await editProjectFile(packaged.default, 'edit.md', [['one', 'uno'], [/t(wo)/u, 'dos'], [' three']]);

    expect(await readFile(path, 'utf8')).toBe('uno dos\n');
  });

  test('fails loudly and writes nothing when a fragment is missing', async () => {
    const path = join(packaged.default, 'edit-missing.md');
    await writeFile(path, 'one two\n');

    await expect(
      editProjectFile(packaged.default, 'edit-missing.md', [
        ['one', 'uno'],
        ['four', '4'],
      ]),
    ).rejects.toThrow('Theme setup cannot customize edit-missing.md: four');
    expect(await readFile(path, 'utf8')).toBe('one two\n');
  });
});
