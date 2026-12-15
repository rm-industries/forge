import { cp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { catppuccinDocs, type ThemeDocs } from './catppuccin-docs.ts';
import { customDocs } from './custom-docs.ts';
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

/** Replaces each packaged Catppuccin system doc region with the custom text. */
const tailorDocs = async (projectRoot: string, docs: ThemeDocs) => {
  const system = catppuccinDocs('system');
  await editProjectFile(projectRoot, 'docs/guides/themes-and-accessibility.md', [[system.guide, docs.guide]]);
  await editProjectFile(projectRoot, 'AGENTS.md', [[system.agents, docs.agents]]);
  await editProjectFile(projectRoot, 'docs/accessibility-checklist.md', [[system.checklist, docs.checklist]]);
  // The minimal starter's README links to the guide instead of describing themes.
  if ((await readFile(join(projectRoot, 'README.md'), 'utf8')).includes('\n## Styling and themes\n')) {
    await editProjectFile(projectRoot, 'README.md', [
      [system.readme, docs.readme],
      [system.layoutNote, docs.layoutNote],
    ]);
  }
};

export const customPreset: ThemePreset = {
  exclusions: (colorScheme) => {
    if (colorScheme !== 'system') throw new UnsupportedThemeSetupError({ theme: 'custom', colorScheme });
    return catppuccinFlavorFiles;
  },
  apply: async (projectRoot, colorScheme) => {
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
    await tailorDocs(projectRoot, customDocs(colorScheme));
  },
};
