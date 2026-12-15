import type { ThemeMatrixEntry } from './types.ts';

const latte = { name: 'latte', colorScheme: 'light', browserColor: '#eff1f5' } as const;
const mocha = { name: 'mocha', colorScheme: 'dark', browserColor: '#1e1e2e' } as const;

export const catppuccinEntries: ThemeMatrixEntry[] = [
  {
    name: 'catppuccin-system',
    args: ['--theme', 'catppuccin', '--color-scheme', 'system'],
    themes: [latte, mocha],
    dataThemes: ['frappe', 'latte', 'macchiato', 'mocha'],
  },
];
