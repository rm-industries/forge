import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { catppuccinDocs } from './catppuccin-docs.ts';
import { type ColorScheme, editProjectFile, type ThemePreset } from './shared.ts';

const flavors = ['latte', 'frappe', 'macchiato', 'mocha'] as const;
const fixedFlavor = { light: 'latte', dark: 'mocha' } as const;
const themeFile = (flavor: string) => `src/themes/catppuccinTheme.${flavor}.ts`;
const removedFlavors = (colorScheme: Exclude<ColorScheme, 'system'>) =>
  flavors.filter((flavor) => flavor !== fixedFlavor[colorScheme]);

/** Replaces each Catppuccin system region with the selected setup's text. */
const tailorDocs = async (projectRoot: string, colorScheme: Exclude<ColorScheme, 'system'>) => {
  const [system, selected] = [catppuccinDocs('system'), catppuccinDocs(colorScheme)];
  await editProjectFile(projectRoot, 'docs/guides/themes-and-accessibility.md', [[system.guide, selected.guide]]);
  await editProjectFile(projectRoot, 'AGENTS.md', [[system.agents, selected.agents]]);
  await editProjectFile(projectRoot, 'docs/accessibility-checklist.md', [[system.checklist, selected.checklist]]);
  // The minimal starter's README links to the guide instead of describing themes.
  if ((await readFile(join(projectRoot, 'README.md'), 'utf8')).includes('\n## Styling and themes\n')) {
    await editProjectFile(projectRoot, 'README.md', [
      [system.readme, selected.readme],
      [system.layoutNote, selected.layoutNote],
    ]);
  }
};

/** The packaged starters ship the Catppuccin system setup; fixed schemes keep one flavor. */
export const catppuccinPreset: ThemePreset = {
  exclusions: (colorScheme) => (colorScheme === 'system' ? [] : removedFlavors(colorScheme).map(themeFile)),
  apply: async (projectRoot, colorScheme) => {
    if (colorScheme === 'system') return;
    const removed = removedFlavors(colorScheme);
    await editProjectFile(
      projectRoot,
      'src/styles/global.css',
      removed.map((flavor) => [`@plugin '../themes/catppuccinTheme.${flavor}.ts';\n`]),
    );
    await editProjectFile(projectRoot, 'src/themes/site-theme.ts', [
      // Matches the starter's Oxfmt output, which fits one entry on a line.
      [
        "= [\n  catppuccinTheme('latte'),\n  catppuccinTheme('mocha'),\n];",
        `= [catppuccinTheme('${fixedFlavor[colorScheme]}')];`,
      ],
      [
        `export const selectableThemes: readonly string[] = ['latte', 'frappe', 'macchiato', 'mocha'];`,
        `export const selectableThemes: readonly string[] = ['${fixedFlavor[colorScheme]}'];`,
      ],
    ]);
    await editProjectFile(projectRoot, 'cspell.config.ts', [["    'Macchiato',\n"]]);
    await tailorDocs(projectRoot, colorScheme);
  },
};
