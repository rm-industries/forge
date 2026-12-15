// cspell:ignore frapp
import type { ThemeMatrixEntry } from './types.ts';

const neutralLight = { name: 'neutral-light', colorScheme: 'light', browserColor: '#f9fafb' } as const;
const neutralDark = { name: 'neutral-dark', colorScheme: 'dark', browserColor: '#16181c' } as const;

const catppuccinDependencies = ['@catppuccin/daisyui', '@catppuccin/palette'];
const catppuccin = /catppuccin|latte|mocha|frapp|macchiato/iu;

const catppuccinFiles = ['latte', 'frappe', 'macchiato', 'mocha'].map(
  (flavor) => `src/themes/catppuccinTheme.${flavor}.ts`,
);

export const customEntries: ThemeMatrixEntry[] = [
  {
    // Selecting the custom palettes alone follows the operating system.
    name: 'custom-system',
    args: ['--theme', 'custom'],
    themes: [neutralLight, neutralDark],
    dataThemes: ['neutral-light', 'neutral-dark'],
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
    forbidden: catppuccin,
  },
  ...(['light', 'dark'] as const).map((colorScheme): ThemeMatrixEntry => ({
    name: `custom-${colorScheme}`,
    args: ['--theme', 'custom', '--color-scheme', colorScheme],
    themes: [colorScheme === 'light' ? neutralLight : neutralDark],
    dataThemes: [`neutral-${colorScheme}`],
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
    forbidden: catppuccin,
  })),
];
