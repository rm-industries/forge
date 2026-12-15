import { catppuccinFlavors, catppuccinRemnant, catppuccinThemeFile } from '../../src/theme-setup/catppuccin-flavors.ts';
import { fixedPalette } from '../../src/theme-setup/custom-docs.ts';
import type { FixedColorScheme, SiteTheme } from '../../src/theme-setup/shared.ts';
import type { ThemeMatrixEntry } from './types.ts';

const shippedPalettes = {
  light: { name: fixedPalette.light, colorScheme: 'light', browserColor: '#f9fafb' },
  dark: { name: fixedPalette.dark, colorScheme: 'dark', browserColor: '#16181c' },
} as const satisfies Record<FixedColorScheme, SiteTheme>;

const catppuccinDependencies = ['@catppuccin/daisyui', '@catppuccin/palette'];
const catppuccinFiles = catppuccinFlavors.map(catppuccinThemeFile);

export const customEntries: ThemeMatrixEntry[] = [
  {
    // Selecting the custom palettes alone follows the operating system.
    name: 'custom-system',
    args: ['--theme', 'custom'],
    themes: [shippedPalettes.light, shippedPalettes.dark],
    dataThemes: [fixedPalette.light, fixedPalette.dark],
    absentFiles: catppuccinFiles,
    absentDependencies: catppuccinDependencies,
    docPhrases: {
      'docs/guides/themes-and-accessibility.md': [
        '[daisyUI theme generator](https://daisyui.com/theme-generator/)',
        '`neutral-light` is the',
        '`browserColor`',
      ],
      'AGENTS.md': ['[src/styles/themes.css](src/styles/themes.css)'],
    },
    forbidden: catppuccinRemnant,
  },
  ...(['light', 'dark'] as const satisfies FixedColorScheme[]).map((colorScheme): ThemeMatrixEntry => ({
    name: `custom-${colorScheme}`,
    args: ['--theme', 'custom', '--color-scheme', colorScheme],
    themes: [shippedPalettes[colorScheme]],
    dataThemes: [fixedPalette[colorScheme]],
    absentFiles: catppuccinFiles,
    absentDependencies: catppuccinDependencies,
    docPhrases: {
      'docs/guides/themes-and-accessibility.md': [
        `The site is ${colorScheme}-only`,
        '[daisyUI theme generator](https://daisyui.com/theme-generator/)',
        'To follow the operating-system preference instead',
      ],
      'AGENTS.md': [`The site is ${colorScheme}-only`, '[src/styles/themes.css](src/styles/themes.css)'],
      'docs/accessibility-checklist.md': [`in the ${colorScheme}-only palette.`],
    },
    forbidden: catppuccinRemnant,
  })),
];
