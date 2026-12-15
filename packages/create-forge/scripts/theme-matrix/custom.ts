// cspell:ignore frapp
import type { ThemeMatrixEntry } from './types.ts';

const neutralLight = { name: 'neutral-light', colorScheme: 'light', browserColor: '#f9fafb' } as const;
const neutralDark = { name: 'neutral-dark', colorScheme: 'dark', browserColor: '#16181c' } as const;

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
    absentDependencies: ['@catppuccin/daisyui', '@catppuccin/palette'],
    docPhrases: {
      'docs/guides/themes-and-accessibility.md': [
        '[daisyUI theme generator](https://daisyui.com/theme-generator/)',
        '`neutral-light` is the',
        '`browserColor`',
      ],
      'AGENTS.md': ['[src/styles/themes.css](src/styles/themes.css)'],
    },
    forbidden: /catppuccin|latte|mocha|frapp|macchiato/iu,
  },
];
