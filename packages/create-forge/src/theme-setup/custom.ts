import { cp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { catppuccinDocs, type ThemeDocs } from './catppuccin-docs.ts';
import { customDocs } from './custom-docs.ts';
import { type ColorScheme, editProjectFile, type ThemePreset } from './shared.ts';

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

/** The shipped palette blocks in src/styles/themes.css, light first, each followed by a newline. */
const paletteBlock = (name: string) => `@plugin 'daisyui/theme' \\{\\n  name: '${name}';[\\s\\S]*?\\n\\}\\n`;

const systemHeader = ` * neutral-light is the default palette and neutral-dark follows an operating-system dark
 * preference. To replace one, design a theme at https://daisyui.com/theme-generator/, copy its
 * CSS, and paste it over the matching block. Then:
`;

const fixedHeader = (
  palette: string,
) => ` * ${palette} is the only palette, used under every operating-system preference
 * (docs/guides/themes-and-accessibility.md explains how to follow the preference instead). To
 * replace it, design a theme at https://daisyui.com/theme-generator/, copy its CSS, and paste
 * it over the block. Then:
`;

/**
 * Light-only and dark-only sites keep one of the shipped palettes: the other block and settings entry go, and the
 * kept block is the default without a dark preference, so it applies under either operating-system preference.
 */
const keepOnePalette = async (projectRoot: string, colorScheme: Exclude<ColorScheme, 'system'>) => {
  const [kept, removed] =
    colorScheme === 'light' ? ['neutral-light', 'neutral-dark'] : ['neutral-dark', 'neutral-light'];
  await editProjectFile(projectRoot, 'src/styles/themes.css', [
    [systemHeader, fixedHeader(kept)],
    // Remove the block with the blank line that separates the two.
    colorScheme === 'light'
      ? [new RegExp(`\\n\\n${paletteBlock(removed)}`, 'u'), '\n']
      : [new RegExp(`${paletteBlock(removed)}\\n`, 'u')],
  ]);
  if (colorScheme === 'dark')
    await editProjectFile(projectRoot, 'src/styles/themes.css', [
      [
        "name: 'neutral-dark';\n  default: false;\n  prefersdark: true;",
        "name: 'neutral-dark';\n  default: true;\n  prefersdark: false;",
      ],
    ]);
  await editProjectFile(projectRoot, 'src/themes/site-theme.ts', [
    [new RegExp(`\\n  \\{ name: '${removed}', [^\\n]*`, 'u')],
  ]);
};

export const customPreset: ThemePreset = {
  exclusions: () => catppuccinFlavorFiles,
  apply: async (projectRoot, colorScheme) => {
    await cp(presetFiles, projectRoot, { recursive: true });
    if (colorScheme !== 'system') await keepOnePalette(projectRoot, colorScheme);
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
