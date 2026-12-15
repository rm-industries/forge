import { type ThemePreset, UnsupportedThemeSetupError } from './shared.ts';

/** The packaged starters already ship the Catppuccin system setup, so it needs no exclusions or edits. */
export const catppuccinPreset: ThemePreset = {
  exclusions: (colorScheme) => {
    if (colorScheme !== 'system') throw new UnsupportedThemeSetupError({ theme: 'catppuccin', colorScheme });
    return [];
  },
  apply: async () => {},
};
