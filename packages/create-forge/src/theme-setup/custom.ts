import { cp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { customThemeDocs } from './custom-docs.ts';
import { editProjectFile, type ThemePreset, UnsupportedThemeSetupError } from './shared.ts';

/**
 * Project files the preset adds or replaces (src/styles/themes.css and the settings source with its test).
 * The package build copies them beside the bundled generator; tests read the package source tree.
 */
const presetFiles = fileURLToPath(
  new URL(import.meta.url.endsWith('.ts') ? '../../theme-presets/custom/' : './theme-presets/custom/', import.meta.url),
);

const catppuccinFlavorFiles = ['latte', 'frappe', 'macchiato', 'mocha'].map(
  (flavor) => `src/themes/catppuccinTheme.${flavor}.ts`,
);

export const customPreset: ThemePreset = {
  exclusions: (colorScheme) => {
    if (colorScheme !== 'system') throw new UnsupportedThemeSetupError({ theme: 'custom', colorScheme });
    return catppuccinFlavorFiles;
  },
  apply: async (projectRoot, colorScheme) => {
    const docs = customThemeDocs(colorScheme);
    await cp(presetFiles, projectRoot, { recursive: true });
    await editProjectFile(projectRoot, 'src/styles/global.css', [
      // Drop the flavor registrations without leaving a doubled blank line in either starter.
      [/\n+(?:@plugin '\.\.\/themes\/catppuccinTheme\.\w+\.ts';\n)+\n/u, '\n\n'],
      ["@import './print.css';\n", "@import './print.css';\n@import './themes.css';\n"],
    ]);
    await editProjectFile(projectRoot, 'package.json', [
      [/\n\s*"@catppuccin\/daisyui": "[^"]*",/u],
      [/\n\s*"@catppuccin\/palette": "[^"]*",/u],
    ]);
    await editProjectFile(projectRoot, 'cspell.config.ts', [
      ["    'Catppuccin',\n"],
      ["    'Macchiato',\n", "    'oklch',\n"],
    ]);
    await editProjectFile(projectRoot, 'docs/guides/themes-and-accessibility.md', [
      [/^Forge starts with [^,\n]+ themes,/mu, docs.guideIntro],
      [/^## Choose a theme\n[\s\S]*?(?=^## (?:Check theme changes|Replace fonts)\n)/mu, docs.guide],
    ]);
    await editProjectFile(projectRoot, 'AGENTS.md', [
      [
        /(?:Follow the Catppuccin themes and check\s+UI|Check) changes in (?:both )?light \(Latte\) and\s+dark \(Mocha\) modes/u,
        docs.agents,
      ],
    ]);
    await editProjectFile(projectRoot, 'docs/accessibility-checklist.md', [
      [/in the default Latte and Mocha themes\./u, docs.checklist],
    ]);
    // Only the default starter documents styling in its README and describes themes on its homepage.
    if ((await readFile(join(projectRoot, 'README.md'), 'utf8')).includes('\n## Styling and themes\n')) {
      await editProjectFile(projectRoot, 'README.md', [
        [/(?<=\n## Styling and themes\n\n)[\s\S]*?(?=\n### Fonts\n)/u, docs.readme],
      ]);
      await editProjectFile(projectRoot, 'src/pages/index.astro', [
        ['Start with four Catppuccin flavors,', docs.homepage],
      ]);
    }
  },
};
