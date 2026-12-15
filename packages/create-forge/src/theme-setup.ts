import type { GeneratorOptions } from './options';
import { catppuccinPreset } from './theme-setup/catppuccin.ts';
import { customPreset } from './theme-setup/custom.ts';
import type { ThemePreset, ThemeSetup } from './theme-setup/shared.ts';

export {
  editProjectFile,
  type ColorScheme,
  type FixedColorScheme,
  type ThemeName,
  type ThemeSetup,
} from './theme-setup/shared.ts';

export const resolveThemeSetup = (options: Pick<GeneratorOptions, 'theme' | 'colorScheme'>): ThemeSetup => ({
  theme: options.theme ?? 'catppuccin',
  colorScheme: options.colorScheme ?? 'system',
});

const presetFor = (setup: ThemeSetup): ThemePreset => {
  switch (setup.theme) {
    case 'catppuccin':
      return catppuccinPreset;
    case 'custom':
      return customPreset;
  }
};

/** Packaged files the setup omits; materialization filters them before copying so no user file is deleted. */
export const themeExclusions = (setup: ThemeSetup) => presetFor(setup).exclusions(setup.colorScheme);

/** Tailors a copied project to the setup. The Catppuccin system setup is an identity transform. */
export const applyThemeSetup = async (projectRoot: string, setup: ThemeSetup) =>
  presetFor(setup).apply(projectRoot, setup.colorScheme);
