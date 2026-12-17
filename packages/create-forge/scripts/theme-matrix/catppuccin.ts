import { catppuccinFlavors, catppuccinThemeFile, fixedFlavor } from '../../src/theme-setup/catppuccin-flavors.ts';
import type { FixedColorScheme, SiteTheme } from '../../src/theme-setup/shared.ts';
import type { ThemeMatrixEntry } from './types.ts';

const latte: SiteTheme = { name: 'latte', colorScheme: 'light', browserColor: '#eff1f5' };
const mocha: SiteTheme = { name: 'mocha', colorScheme: 'dark', browserColor: '#1e1e2e' };
/** Theme files a fixed site leaves out: every flavor but the kept one. */
const removedFiles = (colorScheme: FixedColorScheme) =>
  catppuccinFlavors.filter((flavor) => flavor !== fixedFlavor[colorScheme]).map(catppuccinThemeFile);

export const catppuccinEntries: ThemeMatrixEntry[] = [
  {
    name: 'catppuccin-system',
    args: ['--theme', 'catppuccin', '--color-scheme', 'system'],
    themes: [latte, mocha],
    dataThemes: [...catppuccinFlavors],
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
    absentFiles: removedFiles('light'),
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
    absentFiles: removedFiles('dark'),
    docPhrases: {
      'docs/guides/themes-and-accessibility.md': ['The site is dark-only', 'To follow the operating-system preference'],
      'AGENTS.md': ['The site is dark-only'],
      'docs/accessibility-checklist.md': ['dark-only Catppuccin Mocha theme'],
    },
  },
];
