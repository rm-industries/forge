import type { ThemeMatrixEntry } from './types.ts';

const latte = { name: 'latte', colorScheme: 'light', browserColor: '#eff1f5' } as const;
const mocha = { name: 'mocha', colorScheme: 'dark', browserColor: '#1e1e2e' } as const;
const themeFile = (flavor: string) => `src/themes/catppuccinTheme.${flavor}.ts`;

export const catppuccinEntries: ThemeMatrixEntry[] = [
  {
    name: 'catppuccin-system',
    args: ['--theme', 'catppuccin', '--color-scheme', 'system'],
    themes: [latte, mocha],
    dataThemes: ['frappe', 'latte', 'macchiato', 'mocha'],
    docPhrases: {
      'docs/guides/themes-and-accessibility.md': ['Latte is the default\nlight theme and Mocha is the dark theme.'],
    },
  },
  {
    name: 'catppuccin-light',
    // --color-scheme alone keeps the Catppuccin preset.
    args: ['--color-scheme', 'light'],
    themes: [latte],
    dataThemes: ['latte'],
    absentFiles: ['frappe', 'macchiato', 'mocha'].map(themeFile),
    docPhrases: {
      'docs/guides/themes-and-accessibility.md': [
        'The site is light-only',
        'To follow the operating-system preference',
      ],
      'AGENTS.md': ['The site is light-only'],
      'docs/accessibility-checklist.md': ['light-only Catppuccin Latte theme'],
    },
  },
  {
    name: 'catppuccin-dark',
    args: ['--theme', 'catppuccin', '--color-scheme', 'dark'],
    themes: [mocha],
    dataThemes: ['mocha'],
    absentFiles: ['latte', 'frappe', 'macchiato'].map(themeFile),
    docPhrases: {
      'docs/guides/themes-and-accessibility.md': ['The site is dark-only', 'To follow the operating-system preference'],
      'AGENTS.md': ['The site is dark-only'],
      'docs/accessibility-checklist.md': ['dark-only Catppuccin Mocha theme'],
    },
  },
];
