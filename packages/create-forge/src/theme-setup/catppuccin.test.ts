import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { beforeAll, describe, expect, test } from 'vitest';

import { themeExclusions } from '../theme-setup';
import { catppuccinDocs } from './catppuccin-docs.ts';
import { catppuccinThemeFile } from './catppuccin-flavors.ts';
import { filesMatching } from './project-files.ts';
import { starters, usePackagedStarters } from './test-projects.ts';

const { packaged: pristine, generate } = usePackagedStarters('forge-catppuccin-setup-test');

const read = (root: string, path: string) => readFile(join(root, path), 'utf8');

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
      project = await generate(starter, { theme: 'catppuccin', colorScheme });
    });

    test('ships and registers only the selected flavor', async () => {
      expect(themeExclusions({ theme: 'catppuccin', colorScheme })).toEqual(removed.map(catppuccinThemeFile));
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
      // Markdown may explain how to add the other flavor back.
      expect(await filesMatching(project, absent, { include: (path) => !path.endsWith('.md') })).toEqual([]);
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
